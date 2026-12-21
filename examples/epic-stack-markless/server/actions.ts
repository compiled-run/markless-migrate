// The original's route actions (form posts), by path. Filled in page by page.
type Handler = (request: Request, params: Record<string, string>) => Promise<Response> | Response;
export const actions: Array<[string, Handler]> = [];
