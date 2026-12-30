import { Language } from '../../../infra/prisma/prisma-client';
import { EmailMessage } from '../ports/email-sender.port';
import {
  EMAIL_ABOUT,
  EMAIL_AUTOMATIC,
  EMAIL_BODY_FONT,
  EMAIL_HEADING_FONT,
  EMAIL_HELLO,
  EMAIL_LANG_CODE,
  EMAIL_PLACE,
  EMAIL_SHOP_NAME,
  EMAIL_TAGLINE,
  EmailColours,
  EmailLogo,
} from './email-brand.constants';
import {
  EmailBlock,
  EmailFact,
  EmailReceiptLine,
  EmailRecipient,
  EmailWords,
} from './email-content';

/** Between blocks, and between the parts of the plain-text version. */
const PARAGRAPH_BREAK = '\n\n';

/** Fills the rest of the preview line, so a client does not run on into the email's own text. */
const PREHEADER_FILLER = '&#847;&zwnj;&nbsp;'.repeat(60);

/** Escape HTML special characters. & must be escaped first to avoid double-encoding. */
export const escapeHtml = (text: string): string =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/**
 * First name only, and none invented when the account has none: "Hello Friend" is a phrase spam
 * filters weigh, and "Hello ," is what a careless comma leaves behind.
 */
const greeting = (fullName: string, language: Language): string => {
  const name = fullName.trim().split(' ')[0];
  return name ? `${EMAIL_HELLO[language]} ${name},` : `${EMAIL_HELLO[language]},`;
};

type Receipt = Extract<EmailBlock, { kind: 'receipt' }>;

const factText = ({ label, value }: EmailFact): string => `${label}: ${value}`;

const receiptText = ({ title, lines, more, totals, total }: Receipt): string =>
  [
    title,
    ...lines.map(({ name, detail, amount }) => `- ${name}, ${detail}: ${amount}`),
    ...(more === null ? [] : [more]),
    '',
    ...[...totals, total].map(factText),
  ].join('\n');

const textOf = (block: EmailBlock): string => {
  switch (block.kind) {
    case 'button':
      return `${block.lead}\n${block.link}`;
    case 'code':
      return `${block.lead}\n${block.code}`;
    case 'warning':
      return `${block.title}\n${block.text}`;
    case 'facts':
      return block.facts.map(factText).join('\n');
    case 'receipt':
      return receiptText(block);
    default:
      return block.text;
  }
};

const renderText = ({ fullName, language }: EmailRecipient, words: EmailWords): string =>
  [
    greeting(fullName, language),
    ...words.blocks.map(textOf),
    `${EMAIL_SHOP_NAME[language]}, ${EMAIL_PLACE[language]}\n${EMAIL_TAGLINE[language]}\n${EMAIL_AUTOMATIC[language]}\n`,
  ].join(PARAGRAPH_BREAK);

const paragraph = (text: string): string =>
  `<p style="margin:0 0 20px;font-size:16px;line-height:1.65;color:${EmailColours.Ink};">${escapeHtml(text)}</p>`;

/** A table cell carries the colour, because Outlook ignores padding and background on a link. */
const button = (label: string, link: string): string => `
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 28px;">
  <tr><td align="center" bgcolor="${EmailColours.Brand}" style="background:${EmailColours.Brand};border-radius:12px;">
    <a href="${escapeHtml(link)}" style="display:inline-block;padding:15px 30px;font-size:16px;line-height:1.3;font-weight:bold;color:${EmailColours.Card};text-decoration:none;">${escapeHtml(label)}</a>
  </td></tr>
</table>`;

const codeBox = (code: string, lead: string): string => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;">
  <tr><td bgcolor="${EmailColours.Warm}" style="background:${EmailColours.Warm};border-radius:12px;padding:18px 20px 20px;">
    <div style="font-size:14px;line-height:1.6;color:${EmailColours.Subtle};">${escapeHtml(lead)}</div>
    <div style="padding-top:6px;font-family:'Courier New',Courier,monospace;font-size:32px;line-height:1.2;font-weight:bold;letter-spacing:6px;color:${EmailColours.Brand};">${escapeHtml(code)}</div>
  </td></tr>
</table>`;

const warning = (title: string, text: string): string => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 24px;">
  <tr><td bgcolor="${EmailColours.Warm}" style="background:${EmailColours.Warm};border-radius:12px;padding:18px 20px;">
    <div style="font-size:15px;line-height:1.5;font-weight:bold;color:${EmailColours.Ink};">${escapeHtml(title)}</div>
    <div style="padding-top:4px;font-size:15px;line-height:1.65;color:${EmailColours.Ink};">${escapeHtml(text)}</div>
  </td></tr>
</table>`;

const note = (text: string): string =>
  `<p style="margin:0 0 14px;font-size:14px;line-height:1.65;color:${EmailColours.Subtle};">${escapeHtml(text)}</p>`;

const factRow = ({ label, value }: EmailFact): string => `
  <tr>
    <td valign="top" width="36%" style="padding:6px 12px 6px 0;font-size:14px;line-height:1.55;color:${EmailColours.Subtle};">${escapeHtml(label)}</td>
    <td valign="top" style="padding:6px 0;font-size:15px;line-height:1.5;color:${EmailColours.Ink};">${escapeHtml(value)}</td>
  </tr>`;

const factsBox = (facts: readonly EmailFact[]): string => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 28px;">
  <tr><td bgcolor="${EmailColours.Warm}" style="background:${EmailColours.Warm};border-radius:12px;padding:12px 20px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${facts.map(factRow).join('')}
    </table>
  </td></tr>
</table>`;

const receiptRow = ({ name, detail, amount }: EmailReceiptLine): string => `
  <tr>
    <td valign="top" style="border-bottom:1px solid ${EmailColours.Border};padding:12px 12px 12px 0;">
      <div style="font-size:15px;line-height:1.5;font-weight:bold;color:${EmailColours.Ink};">${escapeHtml(name)}</div>
      <div style="font-size:14px;line-height:1.5;color:${EmailColours.Subtle};">${escapeHtml(detail)}</div>
    </td>
    <td valign="top" align="right" style="border-bottom:1px solid ${EmailColours.Border};padding:12px 0;font-size:15px;line-height:1.5;white-space:nowrap;color:${EmailColours.Ink};">${escapeHtml(amount)}</td>
  </tr>`;

const moreRow = (text: string): string => `
  <tr><td colspan="2" style="border-bottom:1px solid ${EmailColours.Border};padding:12px 0;font-size:14px;line-height:1.5;color:${EmailColours.Subtle};">${escapeHtml(text)}</td></tr>`;

const amountRow = ({ label, value }: EmailFact): string => `
  <tr>
    <td style="padding:10px 12px 0 0;font-size:14px;line-height:1.5;color:${EmailColours.Subtle};">${escapeHtml(label)}</td>
    <td align="right" style="padding:10px 0 0;font-size:15px;line-height:1.5;white-space:nowrap;color:${EmailColours.Ink};">${escapeHtml(value)}</td>
  </tr>`;

const totalRow = ({ label, value }: EmailFact): string => `
  <tr>
    <td style="padding:14px 12px 0 0;font-size:16px;line-height:1.4;font-weight:bold;color:${EmailColours.Ink};">${escapeHtml(label)}</td>
    <td align="right" style="padding:14px 0 0;font-size:20px;line-height:1.4;font-weight:bold;white-space:nowrap;color:${EmailColours.Brand};">${escapeHtml(value)}</td>
  </tr>`;

const receipt = ({ title, lines, more, totals, total }: Receipt): string => `
<h2 style="margin:0;font-size:17px;line-height:1.4;font-weight:bold;color:${EmailColours.Brand};">${escapeHtml(title)}</h2>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;">${[
  ...lines.map(receiptRow),
  ...(more === null ? [] : [moreRow(more)]),
  ...totals.map(amountRow),
  totalRow(total),
].join('')}
</table>`;

const htmlOf = (block: EmailBlock): string => {
  switch (block.kind) {
    case 'button':
      return button(block.label, block.link);
    case 'code':
      return codeBox(block.code, block.lead);
    case 'warning':
      return warning(block.title, block.text);
    case 'note':
      return note(block.text);
    case 'facts':
      return factsBox(block.facts);
    case 'receipt':
      return receipt(block);
    default:
      return paragraph(block.text);
  }
};

const LOGO = `
<table role="presentation" cellpadding="0" cellspacing="0" border="0" lang="en">
  <tr>
    <td width="40" height="40" align="center" valign="middle" bgcolor="${EmailColours.BrandDark}" style="width:40px;height:40px;background:${EmailColours.BrandDark};border-radius:12px;font-size:22px;line-height:40px;color:${EmailColours.GoldLight};">${EmailLogo.Glyph}</td>
    <td style="padding-left:12px;">
      <div style="font-family:Georgia,'Times New Roman',serif;font-size:20px;line-height:22px;font-weight:bold;color:${EmailColours.Card};">${EmailLogo.Wordmark}</div>
      <div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:14px;font-weight:bold;letter-spacing:3px;text-transform:uppercase;color:${EmailColours.GoldLight};">${EmailLogo.Submark}</div>
    </td>
  </tr>
</table>`;

const headingOf = ([first, second]: EmailWords['heading'], language: Language): string =>
  `<h1 style="margin:28px 0 0;font-family:${EMAIL_HEADING_FONT[language]};font-size:32px;line-height:1.25;font-weight:bold;color:${EmailColours.Card};">${escapeHtml(first)}<br /><span style="color:${EmailColours.GoldLight};">${escapeHtml(second)}</span></h1>`;

/** Keeps "Home-delivered" in one piece: some clients break a line at its hyphen. */
const unbroken = (text: string): string =>
  text
    .split(' ')
    .map((word) => `<span style="white-space:nowrap;">${escapeHtml(word)}</span>`)
    .join(' ');

/**
 * The one footer under every email, in the colours of the storefront's own. It holds no link, because
 * a security notice may not carry one.
 */
const footerOf = (language: Language): string => `
<div style="font-family:${EMAIL_HEADING_FONT[language]};font-size:20px;line-height:1.4;font-weight:bold;color:${EmailColours.GoldLight};">${unbroken(EMAIL_TAGLINE[language])}</div>
<div style="padding-top:8px;font-size:14px;line-height:1.65;color:${EmailColours.FooterText};">${escapeHtml(EMAIL_ABOUT[language])}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:20px;">
  <tr><td style="border-top:1px solid ${EmailColours.FooterRule};padding-top:16px;font-size:13px;line-height:1.7;color:${EmailColours.FooterFaint};">
    <span style="font-weight:bold;color:${EmailColours.Card};">${EMAIL_SHOP_NAME[language]}</span>, ${EMAIL_PLACE[language]}<br />${EMAIL_AUTOMATIC[language]}
  </td></tr>
</table>`;

/**
 * Tables and inline styles, because that is what mail clients agree on. The conditional comments
 * give Outlook on Windows a fixed width, which is the one it understands.
 */
const renderHtml = ({ fullName, language }: EmailRecipient, words: EmailWords): string => {
  const inner = [paragraph(greeting(fullName, language)), ...words.blocks.map(htmlOf)].join('\n');

  return `<!DOCTYPE html>
<html lang="${EMAIL_LANG_CODE[language]}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta name="color-scheme" content="light" />
<meta name="supported-color-schemes" content="light" />
<title>${escapeHtml(words.subject)}</title>
</head>
<body style="margin:0;padding:0;background:${EmailColours.Page};font-family:${EMAIL_BODY_FONT[language]};color:${EmailColours.Ink};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:${EmailColours.Page};">${escapeHtml(words.preheader)}${PREHEADER_FILLER}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${EmailColours.Page}" style="background:${EmailColours.Page};">
<tr><td align="center" style="padding:24px 12px;">
<!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;text-align:left;">
  <tr><td bgcolor="${EmailColours.Brand}" style="background:${EmailColours.Brand};border-radius:16px 16px 0 0;padding:28px 24px 30px;">
${LOGO}
${headingOf(words.heading, language)}
  </td></tr>
  <tr><td bgcolor="${EmailColours.Card}" style="background:${EmailColours.Card};border:1px solid ${EmailColours.Border};border-top:0;border-bottom:0;padding:28px 24px 14px;font-family:${EMAIL_BODY_FONT[language]};">
${inner}
  </td></tr>
  <tr><td bgcolor="${EmailColours.BrandDark}" style="background:${EmailColours.BrandDark};border-top:4px solid ${EmailColours.GoldLight};border-radius:0 0 16px 16px;padding:26px 24px 28px;font-family:${EMAIL_BODY_FONT[language]};">
${footerOf(language)}
  </td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;
};

/** The HTML and the plain text of one email, made from the same words so they cannot disagree. */
export const renderEmail = (recipient: EmailRecipient, words: EmailWords): EmailMessage => ({
  to: recipient.to,
  subject: words.subject,
  body: renderText(recipient, words),
  html: renderHtml(recipient, words),
});
