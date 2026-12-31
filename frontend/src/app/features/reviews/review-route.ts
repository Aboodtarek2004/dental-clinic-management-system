// Keep the invitation out of query strings, history state and subsequent navigation.
export function consumeInvitation(
  address: Pick<Location, 'pathname' | 'hash'>,
  replace: (path: string) => void,
) {
  const validPath = /^\/review\/?$/.test(address.pathname);
  const fragment = address.hash.slice(1);
  replace('/review');
  return validPath && /^[A-Za-z0-9_-]{22,512}$/.test(fragment) ? fragment : '';
}
