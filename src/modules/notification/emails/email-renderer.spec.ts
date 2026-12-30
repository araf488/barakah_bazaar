import { Language } from '../../../infra/prisma/prisma-client';
import { EmailRecipient, EmailWords } from './email-content';
import { renderEmail } from './email-renderer';

const recipient = (overrides: Partial<EmailRecipient> = {}): EmailRecipient => ({
  to: 'aisha@example.com',
  language: Language.EN,
  fullName: 'Aisha Rahman',
  ...overrides,
});

const words = (overrides: Partial<EmailWords> = {}): EmailWords => ({
  subject: 'A subject',
  preheader: 'A preview line',
  heading: ['First line', 'second line.'],
  blocks: [
    { kind: 'text', text: 'Some words.' },
    { kind: 'button', label: 'Press me', link: 'https://shop.example.com/en', lead: 'Go here:' },
    { kind: 'code', code: '481920', lead: 'Or type this:' },
    { kind: 'warning', title: 'Not you?', text: 'Do this.' },
    { kind: 'note', text: 'Small words.' },
  ],
  ...overrides,
});

describe('renderEmail', () => {
  it('writes the whole plain-text version from the same blocks', () => {
    const message = renderEmail(recipient(), words());

    expect(message.to).toBe('aisha@example.com');
    expect(message.subject).toBe('A subject');
    expect(message.body).toBe(
      'Hello Aisha,\n\n' +
        'Some words.\n\n' +
        'Go here:\nhttps://shop.example.com/en\n\n' +
        'Or type this:\n481920\n\n' +
        'Not you?\nDo this.\n\n' +
        'Small words.\n\n' +
        'Barakah Bazaar, Dhaka, Bangladesh\nHalal. Wholesome. Home-delivered.\n' +
        'Automatic message. Answers are not read.\n',
    );
  });

  it('puts every word of the email in the HTML too', () => {
    const { html } = renderEmail(recipient(), words());

    for (const part of [
      'A preview line',
      'First line',
      'second line.',
      'Hello Aisha,',
      'Some words.',
      'Press me',
      'href="https://shop.example.com/en"',
      'Or type this:',
      '481920',
      'Not you?',
      'Do this.',
      'Small words.',
    ]) {
      expect(html).toContain(part);
    }
  });

  it('frames a Bangla email in Bangla', () => {
    const message = renderEmail(recipient({ language: Language.BN, fullName: 'আয়েশা' }), words());

    expect(message.body.startsWith('হ্যালো আয়েশা,\n\n')).toBe(true);
    expect(
      message.body.endsWith(
        'বারাকাহ বাজার, ঢাকা, বাংলাদেশ\nহালাল আর খাঁটি, আপন ঘরের যত্নে।\nস্বয়ংক্রিয় ইমেইল। এর উত্তর কেউ পড়ে না।\n',
      ),
    ).toBe(true);
    expect(message.html).toContain('<html lang="bn">');
    expect(message.html).toContain('বারাকাহ বাজার</span>, ঢাকা, বাংলাদেশ');
    expect(message.html).toContain('আপনার পরিবারের জন্যও ঠিক তা-ই।');
    expect(message.html).not.toContain('Dhaka');
  });

  it('says it is English when it is', () => {
    expect(renderEmail(recipient(), words()).html).toContain('<html lang="en">');
  });

  it.each(['', '   '])('greets nobody by a made-up name when the name is "%s"', (fullName) => {
    const message = renderEmail(recipient({ fullName }), words());

    expect(message.body.startsWith('Hello,\n')).toBe(true);
    expect(message.html).toContain('>Hello,<');
  });

  it('escapes everything it was given in the HTML, and nothing in the plain text', () => {
    const nasty = `<b>&"'`;
    const message = renderEmail(
      recipient({ fullName: nasty }),
      words({
        subject: nasty,
        preheader: nasty,
        heading: [nasty, nasty],
        blocks: [
          { kind: 'text', text: nasty },
          { kind: 'button', label: nasty, link: nasty, lead: nasty },
          { kind: 'code', code: nasty, lead: nasty },
          { kind: 'warning', title: nasty, text: nasty },
          { kind: 'note', text: nasty },
        ],
      }),
    );

    expect(message.html).not.toContain('<b>');
    // Title, preview line, two heading lines, greeting, text, button and its address, code and its
    // line, warning title and text, note.
    expect(message.html?.split('&lt;b&gt;&amp;&quot;&#39;')).toHaveLength(14);
    expect(message.body).toContain(`Hello ${nasty},`);
    expect(message.body).not.toContain('&lt;');
  });

  it('closes every email with the same footer, which holds no link', () => {
    const footerOf = (html = ''): string =>
      html.slice(html.indexOf('background:#0f2418;border-top'));
    const full = footerOf(renderEmail(recipient(), words()).html);
    const short = footerOf(renderEmail(recipient(), words({ blocks: [] })).html);

    expect(full).toBe(short);
    expect(full.replace(/<[^<>]+>/g, '')).toContain('Halal. Wholesome. Home-delivered.');
    expect(full).toContain('nowrap;">Home-delivered.</span>');
    expect(full).toContain('halal-first destination for everyday groceries');
    expect(full).toContain('Barakah Bazaar</span>, Dhaka, Bangladesh');
    expect(full).toContain('Automatic message. Answers are not read.');
    expect(full).not.toContain('href');
  });

  it('loads nothing from anywhere, so it looks the same with images blocked', () => {
    const { html } = renderEmail(recipient(), words({ blocks: [{ kind: 'text', text: 'Hi.' }] }));

    expect(html).not.toMatch(/<img|<link|@import|url\(|https?:/);
    expect(html).toContain('Barakah</div>');
    expect(html).toContain('Bazaar</div>');
  });

  describe('an order in an email', () => {
    const nasty = '<b>&"\'';
    const escaped = '&lt;b&gt;&amp;&quot;&#39;';
    const receipt = {
      kind: 'receipt' as const,
      title: 'What you ordered',
      lines: [{ name: 'Dates', detail: '2 × 500 g', amount: '৳2,400.00' }],
      more: null,
      totals: [{ label: 'Items', value: '৳2,400.00' }],
      total: { label: 'Total', value: '৳2,460.00' },
    };

    it('lists the facts and the receipt in plain text', () => {
      const { body } = renderEmail(
        recipient(),
        words({
          blocks: [{ kind: 'facts', facts: [{ label: 'Order number', value: 'BB-1' }] }, receipt],
        }),
      );

      expect(body).toContain(
        'Order number: BB-1\n\nWhat you ordered\n- Dates, 2 × 500 g: ৳2,400.00\n\n' +
          'Items: ৳2,400.00\nTotal: ৳2,460.00\n',
      );
    });

    it('escapes every word of them, because names of people and products come from outside', () => {
      const { html } = renderEmail(
        recipient(),
        words({
          blocks: [
            { kind: 'facts', facts: [{ label: nasty, value: nasty }] },
            {
              kind: 'receipt',
              title: nasty,
              lines: [{ name: nasty, detail: nasty, amount: nasty }],
              more: nasty,
              totals: [{ label: nasty, value: nasty }],
              total: { label: nasty, value: nasty },
            },
          ],
        }),
      );

      expect(html).not.toContain(nasty);
      expect(html?.split(escaped)).toHaveLength(12);
    });
  });
});
