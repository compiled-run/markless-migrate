/** Words that name a control or link that ends the session or deletes: held back from journeys, probes and the prefetch recorder alike. */
export const DESTRUCTIVE = /\b(log ?out|sign ?out|delete|remove|destroy|unsubscribe|deactivate|close (my|your) account)\b/i;

/** Whether a control ends the session or deletes, by its name; one without a name (a button that is an icon alone) by the value it submits, `delete-connection`. */
export const isDestructive = (control: { readonly name: string; readonly sends?: string }): boolean => DESTRUCTIVE.test(control.name.trim() || (control.sends ?? ''));
