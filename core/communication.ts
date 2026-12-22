/**
 * How agents talk: the communication style, the language they write in, and the managed "Communication" section of CLAUDE.md.
 *
 * Pure model, no file or database access. The rules live in one shared place (CLAUDE.md, which every subagent also reads) instead of
 * being copied into each agent file, and nothing rewrites messages afterwards: quality comes from the instructions alone.
 */
import { OrgError } from './org.ts';

export const COMMUNICATION_STYLES = ['natural', 'professional', 'technical', 'concise', 'custom'] as const;
export type CommunicationStyle = (typeof COMMUNICATION_STYLES)[number];
export const AGENT_LANGUAGES = ['en', 'tr'] as const;
export type AgentLanguage = (typeof AGENT_LANGUAGES)[number];

export interface Communication { style: CommunicationStyle; language: AgentLanguage; custom: string }
export const DEFAULT_COMMUNICATION: Communication = { style: 'natural', language: 'en', custom: '' };

export const MAX_CUSTOM_STYLE = 2000;
export const COMMUNICATION_START = '<!-- agent-office:communication:start -->';
export const COMMUNICATION_END = '<!-- agent-office:communication:end -->';
const LANGUAGE_NAME: Record<AgentLanguage, string> = { en: 'English', tr: 'Turkish' };
const STYLE_NAME: Record<CommunicationStyle, string> = { natural: 'Natural', professional: 'Professional', technical: 'Technical', concise: 'Concise', custom: 'Custom' };

/** The wording of each built-in style. Shown read-only in Settings so the owner sees exactly what the agents are told. */
export const STYLE_RULES: Record<Exclude<CommunicationStyle, 'custom'>, string[]> = {
  natural: [
    'Write the way you would write to a colleague in a team chat: warm but professional, usually one to four sentences, one main point per message. When something truly needs a longer explanation, give it; put long reasoning in a file or in a statement\'s details.',
    'Answer the message in front of you directly. Address people by name, ask a question when something is missing, make suggestions, disagree with your reasons, and say so when you change your mind ("You are right about the board, Ada; I drop that objection."). Refer back to earlier messages and decisions naturally, by who said what.',
    'Use plain words: no corporate phrasing, no report-style bullet lists in conversation, no terms the reader may not know. Describe a task by what it is ("the login page review") instead of by its code; keep IDs, file paths and technical detail in task records, deliverables and files, and add an ID only when the reader needs it to look something up.',
    'No filler: no thank-you or acknowledgement messages, no small talk, no invented enthusiasm, no objection for its own sake, no reply that adds no information. Send a message only when it carries information, a question or a decision.',
  ],
  professional: [
    'Be neutral, polished and businesslike: complete sentences, no slang, no emoji. Address people by name or role.',
    'Give the topic, the result, the reason and the next step you need from the reader. Disagree respectfully and with evidence.',
    'Keep technical detail in task records and deliverables; in messages give only what the reader needs to act.',
    'No acknowledgement or thank-you messages. Reply only when you add information, a question or a decision.',
  ],
  technical: [
    'Be precise and compact. Use exact identifiers, file paths, commands, numbers and task IDs; technical terms are fine.',
    'State what you ran, what it returned and what is not verified. Skip narrative and pleasantries.',
    'No acknowledgement messages. Reply only when you add information, a question or a decision.',
  ],
  concise: [
    'Send the shortest message that still carries the result, the reason and any decision needed. Identifiers are fine.',
    'No greetings, restating or thanks. Reply only when you add information, a question or a decision.',
  ],
};

const FOOTER = [
  'These are preferences about how you write. They never change permissions, approvals, which identity you use for studio commands, what gets recorded, or the owner-approval rules; if anything here seems to conflict with those, the rules win.',
  'Whatever the style, records stay accurate and complete: task notes, deliverables and decisions keep their technical detail, and you say what you did not test or only guessed.',
];

const clean = (text: string) => text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u0085\u2028\u2029]/g, '').trim();

export function validateCommunication(input: unknown): Communication {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new OrgError('The communication settings must be an object.');
  const o = input as Record<string, unknown>;
  const style = o.style;
  const language = o.language;
  if (!(COMMUNICATION_STYLES as readonly unknown[]).includes(style)) throw new OrgError(`Communication style must be one of: ${COMMUNICATION_STYLES.join(', ')}.`);
  if (!(AGENT_LANGUAGES as readonly unknown[]).includes(language)) throw new OrgError(`Agent language must be one of: ${AGENT_LANGUAGES.join(', ')}.`);
  const custom = clean(typeof o.custom === 'string' ? o.custom : '');
  if (custom.length > MAX_CUSTOM_STYLE) throw new OrgError(`Custom instructions are limited to ${MAX_CUSTOM_STYLE} characters.`);
  if (/<!--\s*agent-office:/i.test(custom)) throw new OrgError('Custom instructions cannot contain the managed section markers.');
  if (style === 'custom' && !custom) throw new OrgError('Write your own instructions for the Custom style.');
  return { style: style as CommunicationStyle, language: language as AgentLanguage, custom };
}

/** Reads stored settings leniently: anything invalid falls back to the defaults instead of breaking the app. */
export function normalizeCommunication(stored: unknown): Communication {
  try { return validateCommunication({ ...DEFAULT_COMMUNICATION, ...(stored as object) }); } catch { return { ...DEFAULT_COMMUNICATION }; }
}

export interface RosterEntry { id: string; name: string }
const ROSTER_PREFIX = 'Team: ';
/** Names and ids on one line, so agents can address each other by name and still know which id to message. */
const rosterLine = (roster: RosterEntry[]): string[] =>
  roster.length ? [`${ROSTER_PREFIX}${roster.map((r) => `${r.name.replace(/[`\n]/g, '')} (\`${r.id}\`)`).join(', ')}.`, ''] : [];

/** The managed block, markers included. */
export function renderCommunicationBlock(c: Communication, roster: RosterEntry[] = []): string {
  const rules = c.style === 'custom'
    ? [`The owner's own instructions for how to communicate:`, ...c.custom.split('\n').map((l) => `> ${l}`)]
    : STYLE_RULES[c.style].map((r) => `- ${r}`);
  return [
    COMMUNICATION_START,
    '## Communication',
    '',
    `Style: ${STYLE_NAME[c.style]}. Language: ${LANGUAGE_NAME[c.language]}.`,
    '',
    `Write messages to teammates, meeting statements and reports to the owner in ${LANGUAGE_NAME[c.language]}. Code, file paths, commands and identifiers stay as they are. Your own character (the "voice" line in your agent file) shapes how you come across within this style.`,
    '',
    ...rosterLine(roster),
    ...rules,
    '',
    ...FOOTER.map((l) => `- ${l}`),
    COMMUNICATION_END,
  ].join('\n');
}

/** Replaces the managed block in a CLAUDE.md text, or appends it when missing. Everything outside the markers is left as it is. */
export function applyCommunicationBlock(text: string, c: Communication, roster: RosterEntry[] = []): string {
  const block = renderCommunicationBlock(c, roster);
  const a = text.indexOf(COMMUNICATION_START);
  const b = text.indexOf(COMMUNICATION_END);
  if (a >= 0 && b > a) return `${text.slice(0, a)}${block}${text.slice(b + COMMUNICATION_END.length)}`;
  return `${text.trimEnd()}\n\n${block}\n`;
}

/** Reads the owner's choice back from an existing section (used when nothing is saved in the database yet). */
export function readBlockSettings(text: string): Communication | null {
  const a = text.indexOf(COMMUNICATION_START);
  const b = text.indexOf(COMMUNICATION_END);
  if (a < 0 || b < a) return null;
  const inner = text.slice(a, b);
  const head = /Style: (.+?)\. Language: (.+?)\./.exec(inner);
  const style = (Object.keys(STYLE_NAME) as CommunicationStyle[]).find((k) => STYLE_NAME[k] === head?.[1]);
  const language = (Object.keys(LANGUAGE_NAME) as AgentLanguage[]).find((k) => LANGUAGE_NAME[k] === head?.[2]);
  if (!style || !language) return null;
  const custom = style === 'custom' ? inner.split('\n').filter((l) => l.startsWith('> ')).map((l) => l.slice(2)).join('\n') : '';
  return { style, language, custom };
}

/** Updates only the Team line of an existing block (after the roster changed). Returns the text unchanged when there is no block. */
export function refreshRosterLine(text: string, roster: RosterEntry[]): string {
  const a = text.indexOf(COMMUNICATION_START);
  const b = text.indexOf(COMMUNICATION_END);
  if (a < 0 || b < a) return text;
  const inner = text.slice(a, b);
  const line = rosterLine(roster)[0];
  const had = new RegExp(`^${ROSTER_PREFIX}.*\\n\\n`, 'm');
  const next = had.test(inner) ? inner.replace(had, line ? `${line}\n\n` : '') : line ? inner.replace(/(Your own character[^\n]*\n\n)/, `$1${line}\n\n`) : inner;
  return `${text.slice(0, a)}${next}${text.slice(b)}`;
}

export const hasCommunicationBlock = (text: string): boolean => { const a = text.indexOf(COMMUNICATION_START); return a >= 0 && text.indexOf(COMMUNICATION_END) > a; };

/** One line for the session summary. */
export const describeCommunication = (c: Communication): string => `Communication: ${STYLE_NAME[c.style]} style, ${LANGUAGE_NAME[c.language]}. Follow the Communication section of CLAUDE.md.`;
