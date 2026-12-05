import { LLMError } from "./llm";

/** Wrap a route handler so thrown errors become JSON responses with a useful message. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      const err = e as NodeJS.ErrnoException;
      if (err.code === "ENOENT") return Response.json({ error: "Not found" }, { status: 404 });
      const status = e instanceof LLMError ? 502 : 400;
      console.error(e);
      return Response.json({ error: err.message ?? "Unexpected error" }, { status });
    }
  };
}
