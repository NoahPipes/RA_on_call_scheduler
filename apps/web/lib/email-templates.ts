/** Email wording (spec 7.3). Plain text: lands better in university inboxes. */
export const templates = {
  invite: (o: { firstName: string; term: string; deadline: string; url: string }) => ({
    subject: `On-call preferences for ${o.term}`,
    text: `Hi ${o.firstName},\n\nYou've been added to the on-call scheduler for ${o.term}. Please submit your night preferences by ${o.deadline}.\n\nSign in with this email address (you'll get a 6-digit code): ${o.url}\n\nIf the code email doesn't show up, check your junk folder.\n`,
  }),
  reminder: (o: { firstName: string; term: string; deadline: string; url: string }) => ({
    subject: `Reminder: on-call preferences for ${o.term}`,
    text: `Hi ${o.firstName},\n\nYou haven't submitted your on-call preferences for ${o.term} yet. Please submit by ${o.deadline}.\n\n${o.url}\n`,
  }),
  /** nights: ready-made lines such as "Sat Oct 31" or "Thu Dec 17 (finals week, 5pm–8am; with Maya)". */
  published: (o: { firstName: string; term: string; nights: string[]; url: string }) => ({
    subject: `The ${o.term} on-call schedule is live`,
    text: `Hi ${o.firstName},\n\nThe on-call schedule for ${o.term} is live. Your nights are:\n\n${o.nights.map((line) => `  • ${line}`).join('\n') || '  (none)'}\n\nSee the full schedule and add your nights to your calendar: ${o.url}\n`,
  }),
};
