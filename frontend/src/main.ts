import { consumeInvitation } from './app/features/reviews/review-route';
// A public review must never start the staff workspace or request its data.
const publicPage = /^\/review(?:\/|$)/.test(location.pathname);
let start: Promise<unknown>;
if (publicPage) {
  const token = consumeInvitation(location, (path) => history.replaceState(null, '', path));
  document.title = 'Session review · تقييم الجلسة';
  start = import('./app/features/reviews/public-entry').then((m) => m.start(token));
} else {
  start = import('./app/clinic-entry').then((m) => m.start());
}
start.catch((error: unknown) => {
  const root = document.querySelector('app-root');
  if (!root) return;
  const ar =
    document.documentElement.lang.split('-')[0] === 'ar' || navigator.language.startsWith('ar');
  const message = document.createElement('p');
  message.setAttribute('role', 'alert');
  if (publicPage) {
    message.textContent = ar
      ? 'تعذّر فتح التقييم. تحقّق من اتصالك وامسح الرمز مجددًا.'
      : 'Unable to open the review. Check your connection and scan again.';
    root.replaceChildren(message);
    return;
  }
  const signIn = error instanceof Error && error.message.startsWith('Sign in to');
  message.textContent = signIn
    ? ar
      ? 'سجّل الدخول إلى نظام العيادة ثم أعد المحاولة.'
      : 'Sign in to the clinic, then reload the workspace.'
    : ar
      ? 'تعذّر تحميل مساحة عمل العيادة. تحقق من الاتصال ثم أعد المحاولة.'
      : 'Could not load the clinic workspace. Check the connection and try again.';
  const retry = document.createElement('button');
  retry.textContent = ar ? 'إعادة المحاولة' : 'Try again';
  retry.onclick = () => window.location.reload();
  root.replaceChildren(message, retry);
});
