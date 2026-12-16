/** What every assistant tool returns: text, or the thrown string as an error. */

function text(body: string, isError = false) {
  return { content: [{ type: "text" as const, text: body }], isError };
}

/** Run a tool body; a thrown string comes back as the error the model reads. */
export async function attempt(body: () => Promise<string> | string) {
  try {
    return text(await body());
  } catch (e) {
    return text(typeof e === "string" ? e : String(e), true);
  }
}

export const json = (value: unknown) => JSON.stringify(value, null, 2);
