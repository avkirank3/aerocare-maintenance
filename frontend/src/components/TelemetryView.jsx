import { useMemo, useState } from 'react';

function getGaugeLevel(value, warn, max) {
  if (value === null || value === undefined) return 'level-ok';
  const pct = (value / max) * 100;
  if (pct > 90 || value >= warn * 1.1) return 'level-danger';
  if (value >= warn) return 'level-warn';
  return 'level-ok';
}

function getTrendArrow(direction) {
  switch (direction) {
    case 'INCREASING':
      return '↑';
    case 'DECREASING':
      return '↓';
    case 'STABLE':
      return '→';
    default:
      return '·';
  }
}

export default function TelemetryView({ analyticsResult }) {
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'active'

  const currentRecord = analyticsResult?.summary?.current_record;
  const historicalAnalysis = analyticsResult?.summary?.historical_analysis || [];
  const windowSize = analyticsResult?.summary?.historical_window_size || 10;

  const engineGauges = useMemo(() => {
    if (!currentRecord) return [];
    return [
      { label: 'Engine Temp', value: currentRecord.Engine_Temperature, unit: '°C', max: 1600, warn: 676 },
      { label: 'EGT', value: currentRecord.Exhaust_Gas_Temperature, unit: '°C', max: 1200, warn: 648 },
      { label: 'Oil Temp', value: currentRecord.Oil_Temperature, unit: '°C', max: 280, warn: 95 },
      { label: 'Oil Pressure', value: currentRecord.Oil_Pressure, unit: 'psi', max: 110, warn: 65 },
      { label: 'Engine RPM', value: currentRecord.Engine_RPM, unit: 'RPM', max: 12500, warn: 10500 },
      { label: 'Fuel Flow', value: currentRecord.Fuel_Flow, unit: 'kg/h', max: 3200, warn: 2382 },
      { label: 'Compressor', value: currentRecord.Compressor_Pressure, unit: 'psi', max: 60, warn: 42.7 },
      { label: 'Hydraulic', value: currentRecord.Hydraulic_Pressure, unit: 'psi', max: 5200, warn: 3200 },
    ];
  }, [currentRecord]);

  const filteredSignals = useMemo(() => {
    if (filterMode === 'active') {
      return historicalAnalysis.filter((item) => item.trend_direction !== 'STABLE');
    }
    return historicalAnalysis;
  }, [filterMode, historicalAnalysis]);

  if (!analyticsResult) return null;

  return (
    <div className="telemetry-stack">
      {/* Instrument Gauges */}
      <section className="subpanel">
        <div className="subpanel-header">
          <div>
            <h4>Propulsion &amp; Airframe Readings</h4>
            <p>Latest landed cycle snapshot (#{analyticsResult.summary?.latest_flight_cycle})</p>
          </div>
          <span className="mono-tag">
            Ambient {currentRecord?.Ambient_Temperature?.toFixed(1) ?? 'N/A'}°C · RH {currentRecord?.Humidity ?? 'N/A'}%
          </span>
        </div>

        <div className="gauge-grid">
          {engineGauges.map((gauge) => {
            const val = Number(gauge.value ?? 0);
            const pct = Math.min(Math.max((val / gauge.max) * 100, 0), 100);
            const warnPct = Math.min((gauge.warn / gauge.max) * 100, 100);
            const level = getGaugeLevel(gauge.value, gauge.warn, gauge.max);

            return (
              <div className="gauge-card" key={gauge.label}>
                <div className="gauge-top">
                  <span className="gauge-label">{gauge.label}</span>
                  <span className={`gauge-dot ${level}`} />
                </div>
                <div className="gauge-value-row">
                  <span className="gauge-value">{gauge.value?.toLocaleString() ?? 'N/A'}</span>
                  <span className="gauge-unit">{gauge.unit}</span>
                </div>
                <div className="gauge-bar-track" title={`Reference mark: ${gauge.warn} ${gauge.unit}`}>
                  <div className={`gauge-bar-fill ${level}`} style={{ width: `${pct}%` }} />
                  <span className="gauge-warn-tick" style={{ left: `${warnPct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Historical Comparison Table */}
      <section className="subpanel">
        <div className="subpanel-header">
          <div>
            <h4>Baseline Deviation Matrix</h4>
            <p>Compared against prior {windowSize}-flight historical average</p>
          </div>
          <div className="segmented-mini">
            <button
              type="button"
              className={filterMode === 'all' ? 'active' : ''}
              onClick={() => setFilterMode('all')}
            >
              All ({historicalAnalysis.length})
            </button>
            <button
              type="button"
              className={filterMode === 'active' ? 'active' : ''}
              onClick={() => setFilterMode('active')}
            >
              Shifting ({historicalAnalysis.filter((i) => i.trend_direction !== 'STABLE').length})
            </button>
          </div>
        </div>

        <div className="table-wrap">
          <table className="signal-table">
            <thead>
              <tr>
                <th>Parameter</th>
                <th className="num">Latest</th>
                <th className="num">Hist. Avg</th>
                <th className="num">Delta</th>
                <th className="right">Trend</th>
              </tr>
            </thead>
            <tbody>
              {filteredSignals.map((item) => (
                <tr key={item.column}>
                  <td className="param-cell">{item.column.replace(/_/g, ' ')}</td>
                  <td className="num mono">{item.latest_value.toLocaleString()}</td>
                  <td className="num mono muted">{item.historical_average.toLocaleString()}</td>
                  <td className={`num mono delta ${item.change_percent >= 0 ? 'pos' : 'neg'}`}>
                    {item.change_percent > 0 ? '+' : ''}
                    {item.change_percent.toFixed(1)}%
                  </td>
                  <td className="right">
                    <span className={`trend-pill ${item.trend_direction.toLowerCase()}`}>
                      <span>{getTrendArrow(item.trend_direction)}</span>
                      {item.trend_direction}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
