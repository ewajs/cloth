import { describe, expect, it } from 'vitest';
import { FAILURE_MAX_CHARS, failureText } from './failureText';

describe('failureText', () => {
  it("shows a WebKit Metal compile failure's compiler message, not the generated source", () => {
    const msl = '#include <metal_stdlib>\nusing namespace metal;\n'.repeat(200);
    const compiler =
      'program_source:12:5: error: field may not be qualified with an address space\n    thread uint compare;';
    const message = `Failed to compile the shader source, generated metal:\n${msl} - error ${compiler}`;
    expect(failureText(message)).toBe(`Metal compiler: ${compiler}`);
  });

  it('shows any other error from its start', () => {
    expect(failureText('Out of memory')).toBe('Out of memory');
  });

  it('cuts long text and says so', () => {
    const text = failureText('x'.repeat(FAILURE_MAX_CHARS * 2));
    expect(text).toHaveLength(FAILURE_MAX_CHARS + 1);
    expect(text.endsWith('…')).toBe(true);
  });
});
