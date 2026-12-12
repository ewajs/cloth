/** Longest failure text the `?debug` overlay shows (shader errors can run to pages). */
export const FAILURE_MAX_CHARS = 600;

/**
 * Marks the start of the compiler's own message in a WebKit shader error. WebKit's
 * `ShaderModule.mm` formats a failed Metal compile as
 * `"Failed to compile the shader source, generated metal:\n<the whole MSL source> - error <compiler message>"`,
 * so the line that says what went wrong comes after pages of generated source.
 */
const METAL_ERROR_MARK = ' - error ';

/**
 * The part of an engine's start-up error worth showing on a phone. For a WebKit Metal compile
 * failure that is the compiler's message, not the generated source in front of it (NeDO on
 * iPhone, issue #49); anything else is shown from its start. Either way it is cut to
 * `FAILURE_MAX_CHARS`.
 */
export function failureText(message: string): string {
  const mark = message.lastIndexOf(METAL_ERROR_MARK);
  const text =
    message.startsWith('Failed to compile the shader source') && mark >= 0
      ? `Metal compiler: ${message.slice(mark + METAL_ERROR_MARK.length).trim()}`
      : message;
  return text.length > FAILURE_MAX_CHARS ? `${text.slice(0, FAILURE_MAX_CHARS)}…` : text;
}
