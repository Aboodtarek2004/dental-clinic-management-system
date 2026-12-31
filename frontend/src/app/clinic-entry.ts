import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app.config';
import { App } from './app';
export const start = () => bootstrapApplication(App, appConfig);
