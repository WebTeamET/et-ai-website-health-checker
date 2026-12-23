// Visitors never see technical error text: only messages our own server wrote, or SORRY.
export const SORRY = "Something went wrong on our side. Please try again in a few minutes.";

/** An error whose message was written for visitors. */
export class UserError extends Error {}

/** What to show for any caught error; anything technical goes to the console only. */
export function visitorMessage(err: unknown): string {
  if (err instanceof UserError) return err.message;
  console.error(err);
  return SORRY;
}
