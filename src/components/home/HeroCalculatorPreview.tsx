import { useId, useState } from 'react';
import { projects, type Locale } from '../../lib/content';
import { calculateNzLifeReality, defaultNzLifeInputs } from '../../lib/nzLifeRealityCalculator';
import { localize } from '../../lib/routes';

export function HeroCalculatorPreview({ locale }: { locale: Locale }) {
  const ja = locale === 'ja';
  const id = useId();
  const [hourlyWage, setHourlyWage] = useState(defaultNzLifeInputs.hourlyWage);
  const [weeklyRent, setWeeklyRent] = useState(defaultNzLifeInputs.weeklyRent);
  const { monthlyRemaining } = calculateNzLifeReality({ ...defaultNzLifeInputs, hourlyWage, weeklyRent });
  const format = new Intl.NumberFormat(ja ? 'ja-NZ' : 'en-NZ', { maximumFractionDigits: 0 });
  const ranges = [
    { key: 'wage', value: hourlyWage, update: setHourlyWage, min: 10, max: 60, step: 0.05, label: ja ? '時給（NZD）' : 'Hourly wage (NZD)' },
    { key: 'rent', value: weeklyRent, update: setWeeklyRent, min: 0, max: 1000, step: 5, label: ja ? '週の家賃（NZD）' : 'Weekly rent (NZD)' }
  ];

  return (
    <div className="phone-stage">
      <div className="calculator-phone" aria-labelledby={`${id}-title`}>
        <img className="phone-frame" src="/assets/home/v0/iphone-frame.png" alt="" width={609} height={1243} decoding="async" />
        <div className="phone-screen">
          <div className="phone-app">
            <div className="phone-app-heading">
              <i className="phone-app-icon ri-calculator-line" aria-hidden="true" />
              <span className="phone-app-title" id={`${id}-title`}>{projects[locale].calculatorTitle}</span>
            </div>
            <output className="budget-result" data-deficit={monthlyRemaining < 0} htmlFor={`${id}-wage ${id}-rent`} aria-live="off">
              <span>{ja ? '月に残る金額（概算）' : 'Estimated monthly balance'}</span>
              <strong className="budget-result-numbers">{format.format(monthlyRemaining)} <small>NZD</small></strong>
            </output>
            <div className="phone-controls">
              {ranges.map(({ key, value, update, min, max, step, label }) => (
                <div className="budget-control" key={key}>
                  <div className="budget-control-heading">
                    <label htmlFor={`${id}-${key}`}>{label}</label>
                    <span className="budget-value" aria-hidden="true">${key === 'wage' ? value.toFixed(2) : format.format(value)}</span>
                  </div>
                  <input className="budget-range" type="range" id={`${id}-${key}`} min={min} max={max} step={step} value={value} onChange={(event) => update(event.currentTarget.valueAsNumber)} />
                </div>
              ))}
            </div>
            <p className="phone-assumptions">{ja ? '勤務時間や他の費用は計算機の初期値。手取りは概算です。' : 'Other inputs use defaults. Take-home pay is an estimate.'}</p>
            <a className="phone-cta" href={localize(locale, '/tools/nz-life-reality-calculator')}>
              {ja ? '計算機を試す' : 'Try the calculator'}
              <i className="ri-arrow-right-line" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
