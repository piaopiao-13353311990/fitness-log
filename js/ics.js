// Pure client-side .ics generator for iPad / Android / PC native calendar reminders
const WEEKDAY_MAP = {
  '周一': { byday: 'MO', jsDay: 1 },
  '周二': { byday: 'TU', jsDay: 2 },
  '周三': { byday: 'WE', jsDay: 3 },
  '周四': { byday: 'TH', jsDay: 4 },
  '周五': { byday: 'FR', jsDay: 5 },
  '周六': { byday: 'SA', jsDay: 6 },
  '周日': { byday: 'SU', jsDay: 0 }
};

function pad(n) { return String(n).padStart(2, '0'); }

function nextDateForJsDay(jsDay) {
  const d = new Date();
  const diff = (jsDay - d.getDay() + 7) % 7 || 7;
  d.setDate(d.getDate() + diff);
  return d;
}

function fmtLocal(d, hh, mm) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(hh)}${pad(mm)}00`;
}

export function downloadWorkoutICS({ plans, timeStr = '19:00', durationMin = 60, alarmMin = 30, weeks = 12 }) {
  const [hh, mm] = timeStr.split(':').map(n => parseInt(n, 10) || 0);
  const now = new Date();
  const dtstamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}00Z`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//QingLian Fitness//Workout Schedule//CN',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:轻练·每周训练提醒'
  ];

  plans.forEach((p, idx) => {
    const wd = WEEKDAY_MAP[p.weekday];
    if (!wd) return;
    const startDate = nextDateForJsDay(wd.jsDay);
    const endDate = new Date(startDate.getTime());
    const totalMin = hh * 60 + mm + durationMin;
    const endH = Math.floor(totalMin / 60) % 24;
    const endM = totalMin % 60;
    const exList = (p.items || []).map(i => `${i.name} ${i.w}×${i.r}×${i.sets}组`).join('\\n');

    lines.push(
      'BEGIN:VEVENT',
      `UID:qinglian-plan-${p.id || idx}-${Date.now()}@local`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART:${fmtLocal(startDate, hh, mm)}`,
      `DTEND:${fmtLocal(endDate, endH, endM)}`,
      `RRULE:FREQ=WEEKLY;COUNT=${weeks};BYDAY=${wd.byday}`,
      `SUMMARY:🏋️ 轻练 · ${p.name}`,
      `DESCRIPTION:今日训练清单：\\n${exList}\\n\\n记得练前激活与练后拉伸！`,
      'BEGIN:VALARM',
      `TRIGGER:-PT${alarmMin}M`,
      'ACTION:DISPLAY',
      `DESCRIPTION:还有 ${alarmMin} 分钟开始「${p.name}」，准备换装备出发！`,
      'END:VALARM',
      'END:VEVENT'
    );
  });

  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '轻练_每周训练提醒.ics';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 300);
}
