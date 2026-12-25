import { inject } from '@angular/core';
import { LEANSCOPE_CONFIG } from '@leanscope/app-kit-angular';

/** The chat parts' own texts. An app overrides any of them through the part's inputs. */
const TEXT = {
  en: {
    fieldLabel: 'Your question',
    placeholder: 'What would you like to know?',
    busy: 'One moment …',
    send: 'Send question',
    examples: 'Example questions',
    close: 'Close',
    context: 'Reference',
    working: 'Working on it',
  },
  de: {
    fieldLabel: 'Deine Frage',
    placeholder: 'Was möchtest du wissen?',
    busy: 'Einen Moment …',
    send: 'Frage senden',
    examples: 'Beispielfragen',
    close: 'Schließen',
    context: 'Bezug',
    working: 'Wird bearbeitet',
  },
} as const;

export type ChatText = { readonly [K in keyof (typeof TEXT)['en']]: string };

/** German for a `de` locale (LEANSCOPE_CONFIG), else English. Call in an injection context. */
export function chatText(): ChatText {
  return inject(LEANSCOPE_CONFIG, { optional: true })?.locale?.toLowerCase().startsWith('de') ? TEXT.de : TEXT.en;
}
