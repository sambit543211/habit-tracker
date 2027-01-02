/** The screens scroll inside #app-scroll (below the status bar), not the page. */
export const scroller = () => document.getElementById('app-scroll');
export const scrollToTop = () => {
  const el = scroller();
  if (el) el.scrollTo({ top: 0 });
  else window.scrollTo({ top: 0 });
};
