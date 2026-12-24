import type { PendingQuestion } from './agent-server.types';
import { answerFields, toAnswer, fileNameFromUrl } from './answer-fields';

const question = (q: Partial<PendingQuestion>): PendingQuestion => ({
  guid: 's1',
  fieldKeys: [],
  required: [],
  ...q,
});

describe('answerFields', () => {
  it('answers a plain-text prompt with one message field', () => {
    const fields = answerFields(
      question({
        schema: {
          type: 'object',
          properties: { message: { type: 'string' } },
          required: ['message'],
        },
        fieldKeys: ['message'],
        required: ['message'],
      }),
    );
    expect(fields).toHaveLength(1);
    expect(fields[0]).toMatchObject({
      key: 'message',
      kind: 'text',
      required: true,
      label: 'Your answer',
    });
  });

  it('falls back to a message field without a schema', () => {
    expect(answerFields(question({}))[0]).toMatchObject({ key: 'message', kind: 'text' });
  });

  it('derives kinds, choices and prefill from the schema', () => {
    const fields = answerFields(
      question({
        schema: {
          properties: {
            fullName: { type: 'string' },
            age: { type: 'integer' },
            agrees: { type: 'boolean' },
            size: { enum: ['S', 'M'] },
            plan: {
              oneOf: [
                { const: 'a', title: 'Plan A' },
                { const: 'b', title: 'Plan B' },
              ],
            },
            address: { type: 'object' },
          },
        },
        fieldKeys: ['fullName', 'age', 'agrees', 'size', 'plan', 'address'],
        required: ['fullName'],
        prefill: { fullName: 'Ada' },
      }),
    );
    expect(fields.map((f) => f.kind)).toEqual([
      'text',
      'number',
      'boolean',
      'choice',
      'choice',
      'json',
    ]);
    expect(fields[0]).toMatchObject({ label: 'Full Name', required: true, initial: 'Ada' });
    expect(fields[4].choices).toEqual([
      { value: 'a', label: 'Plan A' },
      { value: 'b', label: 'Plan B' },
    ]);
  });
});

describe('toAnswer', () => {
  const fields = answerFields(
    question({
      schema: {
        properties: {
          name: { type: 'string' },
          age: { type: 'number' },
          extra: { type: 'object' },
        },
      },
      fieldKeys: ['name', 'age', 'extra'],
    }),
  );

  it('converts values and leaves out empty optional fields', () => {
    expect(toAnswer(fields, { name: 'Ada', age: '36', extra: '' })).toEqual({
      name: 'Ada',
      age: 36,
    });
    expect(toAnswer(fields, { name: '', age: '', extra: '{"a":1}' })).toEqual({ extra: { a: 1 } });
  });

  it('names a JSON field that does not parse', () => {
    expect(() => toAnswer(fields, { extra: '{' })).toThrow('"Extra" is not valid JSON.');
  });
});

describe('file fields', () => {
  const fileQuestion = question({
    schema: {
      type: 'object',
      properties: {
        document: { type: 'string', format: 'data-url', contentMediaType: 'text/markdown' },
        stimuli: {
          type: 'array',
          items: { type: 'string', format: 'data-url', contentMediaType: 'image/*' },
        },
      },
    },
    required: ['document'],
  });

  it('recognises one file and several files, with accept from contentMediaType', () => {
    const [document, stimuli] = answerFields(fileQuestion);
    expect(document).toMatchObject({ kind: 'file', multiple: false, accept: 'text/markdown', required: true, initial: [] });
    expect(stimuli).toMatchObject({ kind: 'file', multiple: true, accept: 'image/*', required: false });
  });

  it('answers with the parked refs: one string, or an array', () => {
    const fields = answerFields(fileQuestion);
    expect(toAnswer(fields, { document: ['pending://a/x.md'], stimuli: ['pending://b/1.png', 'pending://c/2.png'] }))
      .toEqual({ document: 'pending://a/x.md', stimuli: ['pending://b/1.png', 'pending://c/2.png'] });
    expect(toAnswer(fields, { document: ['pending://a/x.md'], stimuli: [] })).toEqual({ document: 'pending://a/x.md' });
  });

  it('keeps a pre-filled kept file as the value, and sends its URL unchanged', () => {
    const url = '/api/v1/files/leanscope/c1740c2b-0000-4000-8000-000000000000-praesentation.pptx';
    const fields = answerFields({ ...fileQuestion, prefill: { document: url } });
    expect(fields[0].initial).toEqual([url]);
    expect(fields[1].initial).toEqual([]);
    expect(toAnswer(fields, { document: [url], stimuli: [] })).toEqual({ document: url });
  });
});

describe('fileNameFromUrl', () => {
  it('reads the name after the id, URI-decoded', () => {
    expect(fileNameFromUrl('/api/v1/files/leanscope/c1740c2b-0000-4000-8000-000000000000-Pr%C3%A4sentation.pptx'))
      .toBe('Präsentation.pptx');
    expect(fileNameFromUrl('/api/v1/files/2026/12/23/6eb7aaa7-0000-4000-8000-000000000000-Leitfaden.docx'))
      .toBe('Leitfaden.docx');
  });

  it('shows the id of a file kept before names were added', () => {
    expect(fileNameFromUrl('/api/v1/files/leanscope/c1740c2b-0000-4000-8000-000000000000'))
      .toBe('c1740c2b-0000-4000-8000-000000000000');
  });
});
