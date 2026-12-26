export function claimBrowserEntry(doc: Document, moduleUrl: string): Element | null {
  const entry = new URL(moduleUrl, doc.baseURI);
  const isDocumentEntry = Array.from(doc.querySelectorAll<HTMLScriptElement>('script[type="module"][src]'))
    .some((script) => {
      const source = new URL(script.src, doc.baseURI);
      return source.origin === entry.origin && source.pathname === entry.pathname;
    });

  const root = doc.getElementById('root');
  if (!isDocumentEntry || !root || root.hasAttribute('data-emuhub-mounted')) return null;
  root.setAttribute('data-emuhub-mounted', 'true');
  return root;
}
