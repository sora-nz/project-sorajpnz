import { useId, useState } from 'react';
import { projects, type Locale } from '../../lib/content';
import { calculateNzLifeReality, defaultNzLifeInputs } from '../../lib/nzLifeRealityCalculator';
import { localize } from '../../lib/routes';

export function HeroCalculatorPreview({ locale }: { locale: Locale }) {
  const ja = locale === 'ja';
  const id = useId();
  const [hourlyWage, setHourlyWage] = useState(defaultNzLifeInputs.hourlyWage);
  const [weeklyRent, setWeeklyRent] = useState(defaultNzLifeInputs.weeklyRent);
  const [ownsCar, setOwnsCar] = useState(defaultNzLifeInputs.ownsCar);
  const { monthlyRemaining, carMonthlyCost } = calculateNzLifeReality({
    ...defaultNzLifeInputs, hourlyWage, weeklyRent, ownsCar
  });
  const format = new Intl.NumberFormat(ja ? 'ja-NZ' : 'en-NZ', { maximumFractionDigits: 0 });
  const ranges = [
    { key: 'rent', value: weeklyRent, update: setWeeklyRent, min: 0, max: 1000, step: 5, label: ja ? '週の家賃' : 'Weekly rent' },
    { key: 'wage', value: hourlyWage, update: setHourlyWage, min: 10, max: 60, step: 0.05, label: ja ? '時給（税引き前）' : 'Gross hourly wage' }
  ];

  return (
    <div className="phone-stage">
      <div className="calculator-phone" aria-labelledby={`${id}-title`}>
        <img className="phone-frame" src="/assets/home/v0/iphone-frame.png" alt="" width={609} height={1243} decoding="async" />
        <div className="phone-screen">
          <div className="phone-camera" aria-hidden="true" />
          <div className="phone-app">
            <div className="phone-app-heading">
              <i className="phone-app-icon ri-calculator-line" aria-hidden="true" />
              <span className="phone-app-title" id={`${id}-title`}>{projects[locale].calculatorTitle}</span>
              <span className="phone-app-country">NZ</span>
            </div>
            <output className="budget-result" data-deficit={monthlyRemaining < 0} htmlFor={`${id}-wage ${id}-rent ${id}-car`} aria-live="off">
              <span>{ja ? '月の手残りの目安' : 'Estimated monthly balance'}</span>
              <strong className="budget-result-numbers">{monthlyRemaining < 0 ? '−' : ''}NZ${format.format(Math.abs(monthlyRemaining))}</strong>
            </output>
            <div className="phone-controls">
              {ranges.map(({ key, value, update, min, max, step, label }) => (
                <div className="budget-control" key={key}>
                  <div className="budget-control-heading">
                    <label htmlFor={`${id}-${key}`}>{label}</label>
                    <span className="budget-value" aria-hidden="true">NZ${key === 'wage' ? value.toFixed(2) : format.format(value)}</span>
                  </div>
                  <input className="budget-range" type="range" id={`${id}-${key}`} min={min} max={max} step={step} value={value}
                    aria-valuetext={`${value} NZD`} onChange={(event) => update(event.currentTarget.valueAsNumber)} />
                </div>
              ))}
              <label className="phone-car-row" htmlFor={`${id}-car`}>
                <span><i className="ri-car-line" aria-hidden="true" />{ja ? '車を持つ' : 'Own a car'}</span>
                <span className="phone-car-cost" aria-hidden="true">NZ${format.format(carMonthlyCost)} / {ja ? '月' : 'mo'}</span>
                <input className="budget-switch" id={`${id}-car`} type="checkbox" checked={ownsCar}
                  onChange={(event) => setOwnsCar(event.currentTarget.checked)} />
              </label>
            </div>
            <a className="phone-cta" href={localize(locale, '/tools/nz-life-reality-calculator')}>
              {ja ? '計算機を試す' : 'Try the calculator'}
              <i className="ri-arrow-right-line" aria-hidden="true" />
            </a>
            <p className="phone-assumptions">{ja ? 'ほかの費用は計算機の初期値。手取りは概算です。' : 'Other costs use defaults. Take-home pay is an estimate.'}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
