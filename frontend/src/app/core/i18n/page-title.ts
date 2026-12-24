import { effect, inject, Injectable, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { LanguageService } from './language';

@Injectable()
export class ClinicPageTitle extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly i18n = inject(LanguageService);
  private readonly page = signal('');

  constructor() {
    super();
    effect(() => {
      const product = this.i18n.t('Dental Clinic OS') + ' V2';
      const page = this.page();
      this.title.setTitle(page ? this.i18n.label(page) + ' · ' + product : product);
    });
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.page.set(this.buildTitle(snapshot) ?? '');
  }
}
