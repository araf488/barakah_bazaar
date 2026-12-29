'use client';

import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from 'react';

import { placeText } from '../../../lib/admin/delivery/format';
import {
  comparePlaces,
  MAX_ZONE_PLACES,
  type Place,
  placeKey,
} from '../../../lib/admin/delivery/rules';
import { PLACES_COPY } from '../../../lib/admin/delivery/zoneCopy';
import { fill } from '../../../lib/admin/plural';
import { fetchDistricts, fetchDivisions, fetchUnits } from '../../../lib/geo';
import { PlaceSelect } from '../../account/PlacePicker';
import { usePlaces } from '../../account/usePlaces';
import { QUIET_BUTTON } from '../fields';
import { LEGEND } from './parts';

/** A place another zone has, and that zone's name. */
export interface TakenPlace {
  key: string;
  zone: string;
}

interface Choice {
  division: string;
  district: string;
  unit: string;
}

type Message = { tone: 'said' | 'refused'; text: string };

const NOTHING: Choice = { division: '', district: '', unit: '' };

const toPlace = ({ division, district, unit }: Choice): Place => ({
  division,
  district: district || null,
  unit: unit || null,
});

/** The same choice one level up, so the next thana of a district is one choice away. */
const levelUp = ({ division, district, unit }: Choice): Choice => ({
  division: district ? division : '',
  district: unit ? district : '',
  unit: '',
});

/** Why a place cannot be added, or null when it can. */
const refusalOf = (
  place: Place,
  places: readonly Place[],
  taken: readonly TakenPlace[],
): string | null => {
  if (!place.division) {
    return PLACES_COPY.chooseFirst;
  }
  const key = placeKey(place);
  if (places.some((known) => placeKey(known) === key)) {
    return fill(PLACES_COPY.already, { place: placeText(place) });
  }
  const owner = taken.find((known) => known.key === key);
  if (owner) {
    return fill(PLACES_COPY.taken, { place: placeText(place), zone: owner.zone });
  }
  return places.length >= MAX_ZONE_PLACES ? PLACES_COPY.tooMany : null;
};

/** Division, district, then thana, each list loaded once the level above it is chosen. */
function PlaceChooser({
  choice,
  onChange,
}: {
  choice: Choice;
  onChange: (choice: Choice) => void;
}) {
  const t = useTranslations('address');
  const { division, district, unit } = choice;
  const divisions = usePlaces(fetchDivisions, 'root');
  const districts = usePlaces(division ? () => fetchDistricts(division) : null, division);
  const units = usePlaces(district ? () => fetchUnits(district) : null, district);
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <PlaceSelect
        label={t('fields.division')}
        value={division}
        onChange={(next) => onChange({ ...NOTHING, division: next })}
        places={divisions}
        disabled={false}
      />
      <PlaceSelect
        label={t('fields.district')}
        value={district}
        onChange={(next) => onChange({ division, district: next, unit: '' })}
        places={districts}
        disabled={!division}
        noChoice={division ? fill(PLACES_COPY.wholeDivision, { name: division }) : undefined}
      />
      <PlaceSelect
        label={t('fields.unit')}
        value={unit}
        onChange={(next) => onChange({ division, district, unit: next })}
        places={units}
        disabled={!district}
        noChoice={district ? fill(PLACES_COPY.wholeDistrict, { name: district }) : undefined}
      />
    </div>
  );
}

function PlaceList({
  places,
  listRef,
  onRemove,
}: {
  places: readonly Place[];
  listRef: RefObject<HTMLUListElement | null>;
  onRemove: (index: number) => void;
}) {
  if (places.length === 0) {
    return <p className="text-sm text-subtle">{PLACES_COPY.none}</p>;
  }
  return (
    <ul ref={listRef} aria-label={PLACES_COPY.listLabel} className="flex flex-wrap gap-2">
      {places.map((place, index) => (
        <li
          key={placeKey(place)}
          className="flex max-w-full items-center rounded-xl border border-border bg-warm pl-3 text-sm text-ink"
        >
          <input type="hidden" name="place" value={placeKey(place)} />
          <span className="min-w-0 break-words">{placeText(place)}</span>
          <button
            type="button"
            aria-label={fill(PLACES_COPY.remove, { place: placeText(place) })}
            onClick={() => onRemove(index)}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-subtle transition hover:text-red-800"
          >
            <X aria-hidden="true" size={16} />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** What came of the last press. The status line is always there, so its words are read out. */
function Notice({ message }: { message: Message | null }) {
  const isRefusal = message?.tone === 'refused';
  return (
    <>
      <p role="status" className="min-w-0 text-sm font-medium break-words text-green-800">
        {isRefusal ? null : message?.text}
      </p>
      {isRefusal ? (
        <p role="alert" className="min-w-0 text-sm font-medium break-words text-red-800">
          {message.text}
        </p>
      ) : null}
    </>
  );
}

/** Puts the focus on the next place once one is removed: its button went with it. */
const useFocusAfterRemoval = (places: readonly Place[]) => {
  const listRef = useRef<HTMLUListElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const removed = useRef<number | null>(null);
  useEffect(() => {
    if (removed.current === null) {
      return;
    }
    const buttons = [...(listRef.current?.querySelectorAll('button') ?? [])];
    (buttons[removed.current] ?? buttons.at(-1) ?? addRef.current)?.focus();
    removed.current = null;
  }, [places]);
  return { listRef, addRef, removed };
};

/**
 * The places a zone names. They are sent with the rest of the form, so nothing changes until it is
 * saved; a place chosen but never added is sent too, for the save to be refused rather than drop it.
 */
export function PlacesField({
  initial,
  taken,
  intro,
  savedAt,
}: {
  initial: readonly Place[];
  /** What the other zones name: a place belongs to one zone only. */
  taken: readonly TakenPlace[];
  intro: ReactNode;
  /** When the form was last saved, or null when its last save was refused or there was none. */
  savedAt: number | null;
}) {
  const [places, setPlaces] = useState(() => [...initial].sort(comparePlaces));
  const [choice, setChoice] = useState(NOTHING);
  const [isWaiting, setIsWaiting] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [seenSave, setSeenSave] = useState(savedAt);
  const { listRef, addRef, removed } = useFocusAfterRemoval(places);
  const introId = useId();

  // A saved zone has kept the change, so the line that asks for a save goes.
  if (savedAt !== null && savedAt !== seenSave) {
    setSeenSave(savedAt);
    setMessage(null);
  }

  const choose = (next: Choice) => {
    setChoice(next);
    setIsWaiting(next.division !== '');
    setMessage(null);
  };
  const add = () => {
    const place = toPlace(choice);
    const refusal = refusalOf(place, places, taken);
    if (refusal) {
      setMessage({ tone: 'refused', text: refusal });
      return;
    }
    setPlaces([...places, place].sort(comparePlaces));
    setChoice(levelUp(choice));
    setIsWaiting(false);
    setMessage({ tone: 'said', text: fill(PLACES_COPY.added, { place: placeText(place) }) });
  };
  const remove = (index: number) => {
    const place = places[index];
    if (!place) {
      return;
    }
    removed.current = index;
    setPlaces(places.filter((known) => known !== place));
    setMessage({ tone: 'said', text: fill(PLACES_COPY.removed, { place: placeText(place) }) });
  };

  return (
    <fieldset
      aria-describedby={introId}
      className="grid min-w-0 grid-cols-1 gap-4 rounded-xl border border-border bg-white p-4"
    >
      <legend className={LEGEND}>{PLACES_COPY.heading}</legend>
      <p id={introId} className="text-sm text-subtle">
        {intro}
      </p>
      <PlaceChooser choice={choice} onChange={choose} />
      {isWaiting ? (
        <input type="hidden" name="notAdded" value={placeText(toPlace(choice))} />
      ) : null}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button ref={addRef} type="button" onClick={add} className={QUIET_BUTTON}>
          {PLACES_COPY.add}
        </button>
        <Notice message={message} />
      </div>
      <PlaceList places={places} listRef={listRef} onRemove={remove} />
    </fieldset>
  );
}
