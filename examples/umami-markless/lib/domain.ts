export const DOMAIN_REGEX =
  /^(localhost(:[1-9]\d{0,4})?|[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?|((?=[a-z0-9-_]{1,63}\.)(xn--)?[a-z0-9-_]+(-[a-z0-9-_]+)*\.)+(xn--)?[a-z0-9-_]{2,63})$/;

export const validDomain = (value: string): boolean => DOMAIN_REGEX.test(value);
