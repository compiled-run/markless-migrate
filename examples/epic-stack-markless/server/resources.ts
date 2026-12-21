// The original's other GET resource routes.
type Handler = (request: Request, params: Record<string, string>) => Promise<Response> | Response;
export const resources: Array<[string, Handler]> = [];
