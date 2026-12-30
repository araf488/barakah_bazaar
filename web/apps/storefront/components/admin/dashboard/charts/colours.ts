/** The chart colours, as whole class names: Tailwind only ships the ones it can read here. */
export interface ChartColour {
  /** A bar, a column or the swatch that names it. */
  fill: string;
  /** A ring or a line. */
  stroke: string;
  /** Behind a figure or an icon. */
  tint: string;
  /** Under a line. */
  wash: string;
  icon: string;
}

export type ChartColourName = 'green' | 'gold' | 'plum' | 'blue' | 'coral' | 'teal' | 'grey';

export const CHART_COLOURS: Readonly<Record<ChartColourName, ChartColour>> = {
  green: {
    fill: 'bg-chart-green',
    stroke: 'stroke-chart-green',
    tint: 'bg-chart-green/10',
    wash: 'fill-chart-green/15',
    icon: 'text-chart-green',
  },
  gold: {
    fill: 'bg-chart-gold',
    stroke: 'stroke-chart-gold',
    tint: 'bg-chart-gold/10',
    wash: 'fill-chart-gold/15',
    icon: 'text-chart-gold',
  },
  plum: {
    fill: 'bg-chart-plum',
    stroke: 'stroke-chart-plum',
    tint: 'bg-chart-plum/10',
    wash: 'fill-chart-plum/15',
    icon: 'text-chart-plum',
  },
  blue: {
    fill: 'bg-chart-blue',
    stroke: 'stroke-chart-blue',
    tint: 'bg-chart-blue/10',
    wash: 'fill-chart-blue/15',
    icon: 'text-chart-blue',
  },
  coral: {
    fill: 'bg-chart-coral',
    stroke: 'stroke-chart-coral',
    tint: 'bg-chart-coral/10',
    wash: 'fill-chart-coral/15',
    icon: 'text-chart-coral',
  },
  teal: {
    fill: 'bg-chart-teal',
    stroke: 'stroke-chart-teal',
    tint: 'bg-chart-teal/10',
    wash: 'fill-chart-teal/15',
    icon: 'text-chart-teal',
  },
  /** For a part that is not the point, such as cancelled orders. */
  grey: {
    fill: 'bg-subtle',
    stroke: 'stroke-subtle',
    tint: 'bg-subtle/10',
    wash: 'fill-subtle/15',
    icon: 'text-subtle',
  },
};
