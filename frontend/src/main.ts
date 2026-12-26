import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

bootstrapApplication(App, appConfig).catch((error: unknown) => {
  const root = document.querySelector('app-root');
  if (!root) return;
  const ar =
    document.documentElement.lang.split('-')[0] === 'ar' || navigator.language.startsWith('ar');
  const message = document.createElement('p');
  message.setAttribute('role', 'alert');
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
