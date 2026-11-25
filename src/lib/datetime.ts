const dhakaDateTime = new Intl.DateTimeFormat("en-BD", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Dhaka",
});

export function formatDhakaDateTime(value: Date | string): string {
  return dhakaDateTime.format(typeof value === "string" ? new Date(value) : value);
}
