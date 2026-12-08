/** Runs once when the server starts. Not awaited: requests must not wait for the database. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { scheduleRetention } = await import("./server/retention");
    scheduleRetention();
  }
}
