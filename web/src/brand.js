// The mark is a Q: the square frame is the vault, the loose corner is the second key.
export const NAME = "Quold";
const mark = '<svg viewBox="3 3 27 27" aria-hidden="true"><path d="M3 3H27V17H21V9H9V21H17V27H3Z"/><path d="M21 21H30V30H21Z"/></svg>';
export const brand = (href) => (href ? `<a class="brand" href="${href}">${mark}${NAME}</a>` : `<div class="brand">${mark}${NAME}</div>`);
