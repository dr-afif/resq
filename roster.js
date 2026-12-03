// RESQ Roster Page Controller

document.addEventListener('DOMContentLoaded', () => {
  // Modular ED-Roster Supabase Edge Function endpoint
  const config = window.RESQ_CONFIG || {};
  const ROSTER_API_URL = config.rosterApiUrl || "";
  const ROSTER_CACHE_PREFIX = 'resq_cache_roster_v2_';

  // Fallback Selangor Public Holidays (2025-2026); overlaid by API holidays
  const FALLBACK_HOLIDAYS = {
    // 2025 Selangor Public Holidays
    '2025-01-01': "New Year's Day",
    '2025-01-29': "Chinese New Year",
    '2025-01-30': "Chinese New Year (Day 2)",
    '2025-02-11': "Thaipusam",
    '2025-03-18': "Nuzul Al-Quran",
    '2025-03-31': "Hari Raya Aidilfitri",
    '2025-04-01': "Hari Raya Aidilfitri (Day 2)",
    '2025-05-01': "Labour Day",
    '2025-05-12': "Wesak Day",
    '2025-06-02': "Agong's Birthday",
    '2025-06-07': "Hari Raya Haji",
    '2025-06-27': "Awal Muharram",
    '2025-08-31': "National Day",
    '2025-09-01': "National Day Replacement",
    '2025-09-05': "Maulidur Rasul",
    '2025-09-16': "Malaysia Day",
    '2025-10-20': "Deepavali",
    '2025-12-11': "Sultan of Selangor's Birthday",
    '2025-12-25': "Christmas Day",

    // 2026 Selangor Public Holidays
    '2026-01-01': "New Year's Day",
    '2026-02-01': "Thaipusam",
    '2026-02-02': "Thaipusam Holiday",
    '2026-02-17': "Chinese New Year",
    '2026-02-18': "Chinese New Year Holiday",
    '2026-03-07': "Nuzul Al-Quran",
    '2026-03-20': "Hari Raya Aidilfitri Holiday",
    '2026-03-21': "Hari Raya Aidilfitri",
    '2026-03-22': "Hari Raya Aidilfitri Holiday",
    '2026-03-23': "Hari Raya Aidilfitri Holiday",
    '2026-05-01': "Labour Day",
    '2026-05-27': "Hari Raya Haji",
    '2026-05-31': "Wesak Day",
    '2026-06-01': "Agong's Birthday",
    '2026-06-02': "Wesak Day Holiday",
    '2026-06-17': "Awal Muharram",
    '2026-08-25': "Maulidur Rasul",
    '2026-08-31': "National Day",
    '2026-09-16': "Malaysia Day",
    '2026-11-08': "Deepavali",
    '2026-11-09': "Deepavali Holiday",
    '2026-12-11': "Sultan of Selangor's Birthday",
    '2026-12-25': "Christmas Day",
  };

  // State Variables
  const monthDataCache = {};
  let activeMonth = ""; // Format: YYYY-MM
  let searchQuery = "";
  let latestRequestId = 0;

  // Initialize Month to Current Date
  const today = new Date();
  const currentMonthStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  activeMonth = currentMonthStr;

  // DOM Elements
  const prevBtn = document.getElementById('prev-month-btn');
  const nextBtn = document.getElementById('next-month-btn');
  const currentBtn = document.getElementById('current-month-btn');
  const refreshBtn = document.getElementById('refresh-roster-btn');
  const syncStatus = document.getElementById('roster-sync-status');
  const monthLabel = document.getElementById('active-month-label');
  const tableContainer = document.getElementById('table-container');

  // Event Listeners
  if (prevBtn) prevBtn.addEventListener('click', handlePrevMonth);
  if (nextBtn) nextBtn.addEventListener('click', handleNextMonth);
  if (currentBtn) currentBtn.addEventListener('click', handleCurrentMonth);
  if (refreshBtn) refreshBtn.addEventListener('click', () => fetchRosterData(activeMonth, { force: true }));

  const searchInput = document.getElementById('roster-doctor-search');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      searchQuery = e.target.value.toLowerCase().trim();
      render();
    });
  }

  // Initial load for current month
  switchToMonth(activeMonth);

  // Functions
  function formatStatusTime(timestamp) {
    const date = new Date(Number(timestamp) || Date.now());
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  }

  function setSyncStatus(message) {
    if (syncStatus) syncStatus.textContent = message;
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getCacheKey(month) {
    return `${ROSTER_CACHE_PREFIX}${month}`;
  }

  function getMonthData(month) {
    if (monthDataCache[month]) return monthDataCache[month];

    try {
      const raw = localStorage.getItem(getCacheKey(month));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && Array.isArray(parsed.assignments)) {
          monthDataCache[month] = parsed;
          return parsed;
        }
      }
    } catch (e) {
      console.warn(`Failed to load cached roster for ${month}:`, e);
    }

    return null;
  }

  function saveMonthData(month, payload) {
    monthDataCache[month] = payload;
    try {
      localStorage.setItem(getCacheKey(month), JSON.stringify(payload));
    } catch (e) {
      console.warn(`Failed to save cached roster for ${month}:`, e);
    }
  }

  function switchToMonth(targetMonth) {
    activeMonth = targetMonth;
    const cached = getMonthData(activeMonth);
    if (cached) {
      render();
      setSyncStatus(`Showing cached roster from ${formatStatusTime(cached.cachedAt)}`);
    } else {
      updateMonthHeader();
      showLoadingState();
      setSyncStatus("Loading roster...");
    }
    fetchRosterData(activeMonth);
  }

  async function fetchRosterData(targetMonth = activeMonth, { force = false } = {}) {
    const requestId = ++latestRequestId;
    if (refreshBtn && targetMonth === activeMonth) {
      refreshBtn.disabled = true;
    }

    const existing = getMonthData(targetMonth);
    if (!existing && targetMonth === activeMonth) {
      showLoadingState();
    }

    try {
      if (!ROSTER_API_URL) throw new Error("Roster API URL is not configured");

      const url = new URL(ROSTER_API_URL);
      url.searchParams.set('month', targetMonth);
      if (force) {
        url.searchParams.set('_ts', String(Date.now()));
      }

      const response = await fetch(url.toString(), { cache: 'no-store' });
      if (!response.ok) throw new Error(`Server returned HTTP ${response.status}`);
      const data = await response.json();

      if (!data || typeof data !== 'object' || !Array.isArray(data.assignments)) {
        throw new Error("Invalid roster data format received from server");
      }

      const updatedAt = Date.now();
      const payload = {
        month: data.month || targetMonth,
        status: data.status || 'not_published',
        revision: Number(data.revision || 0),
        publishedAt: data.publishedAt || null,
        amendmentCount: Number(data.amendmentCount || 0),
        holidays: data.holidays && typeof data.holidays === 'object' ? data.holidays : {},
        assignments: data.assignments,
        cachedAt: updatedAt,
      };

      saveMonthData(targetMonth, payload);

      // Ignore stale responses for UI if user already navigated to another month
      if (requestId !== latestRequestId || targetMonth !== activeMonth) {
        return;
      }

      render();
      if (payload.status === 'not_published') {
        setSyncStatus("Schedule not published yet");
      } else {
        setSyncStatus(`Roster updated ${formatStatusTime(updatedAt)}`);
      }
    } catch (error) {
      console.error(`Failed to fetch roster data for ${targetMonth}:`, error);
      if (requestId !== latestRequestId || targetMonth !== activeMonth) {
        return;
      }

      const cached = getMonthData(targetMonth);
      if (!cached) {
        showErrorState("Could not synchronize roster data. Please check your network connection.");
        setSyncStatus("Sync failed");
      } else {
        render();
        setSyncStatus("Offline / cached roster");
      }
    } finally {
      if (refreshBtn && requestId === latestRequestId) {
        refreshBtn.disabled = false;
      }
    }
  }

  function handlePrevMonth() {
    let [year, month] = activeMonth.split('-').map(Number);
    month -= 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
    switchToMonth(`${year}-${String(month).padStart(2, '0')}`);
  }

  function handleNextMonth() {
    let [year, month] = activeMonth.split('-').map(Number);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    switchToMonth(`${year}-${String(month).padStart(2, '0')}`);
  }

  function handleCurrentMonth() {
    switchToMonth(currentMonthStr);
  }

  function getDaysInMonthList(year, month) {
    const date = new Date(year, month - 1, 1);
    const list = [];
    while (date.getMonth() === month - 1) {
      const dayNum = date.getDate();
      const dayName = date.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
      const yyyy = date.getFullYear();
      const mm = String(date.getMonth() + 1).padStart(2, '0');
      const dd = String(dayNum).padStart(2, '0');
      const fullDateStr = `${yyyy}-${mm}-${dd}`;
      list.push({ dayNum, dayName, dateStr: fullDateStr });
      date.setDate(date.getDate() + 1);
    }
    return list;
  }

  function toIsoDate(dateLike) {
    if (!dateLike) return null;
    if (typeof dateLike === 'string') {
      const trimmed = dateLike.trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
      if (trimmed.includes('/')) {
        const [day, month, year] = trimmed.split(/[\\/]/);
        if (day && month && year) {
          return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
        }
      }
    }
    const date = new Date(dateLike);
    if (Number.isNaN(date.getTime())) return null;
    const mm = `${date.getMonth() + 1}`.padStart(2, '0');
    const dd = `${date.getDate()}`.padStart(2, '0');
    return `${date.getFullYear()}-${mm}-${dd}`;
  }

  function mapName(name) {
    if (!name) return '';
    const trimmed = String(name).trim();
    if (trimmed.toUpperCase() === 'SYU') return 'Syuhada';
    return trimmed;
  }

  function isNightShift(shiftName) {
    const up = String(shiftName || '').trim().toUpperCase();
    return (
      up === 'NIGHT' ||
      up === 'N' ||
      up === 'ND' ||
      up.includes('NIGHT') ||
      up.startsWith('ON')
    );
  }

  function updateMonthHeader() {
    const [year, month] = activeMonth.split('-').map(Number);
    const dateObj = new Date(year, month - 1, 1);
    const labelText = dateObj.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }).toUpperCase();
    if (monthLabel) {
      monthLabel.textContent = labelText;
    }
  }

  function showLoadingState() {
    if (tableContainer) {
      tableContainer.innerHTML = `
        <div class="loader-container">
          <div class="spinner"></div>
          <p>Loading roster schedule...</p>
        </div>
      `;
    }
  }

  function showErrorState(message) {
    if (tableContainer) {
      tableContainer.innerHTML = `
        <div class="error-container">
          <h3>Sync Failed</h3>
          <p>${escapeHtml(message)}</p>
          <button class="control-btn" style="margin-top: 1rem;" id="retry-btn">Retry</button>
        </div>
      `;
      const retryBtn = document.getElementById('retry-btn');
      if (retryBtn) {
        retryBtn.addEventListener('click', () => fetchRosterData(activeMonth, { force: true }));
      }
    }
  }

  function render() {
    updateMonthHeader();

    const [year, month] = activeMonth.split('-').map(Number);
    const daysList = getDaysInMonthList(year, month);
    const monthData = getMonthData(activeMonth);
    const assignments = monthData ? monthData.assignments : [];
    const holidays = {
      ...FALLBACK_HOLIDAYS,
      ...(monthData && monthData.holidays ? monthData.holidays : {}),
    };

    // Group assignments by Date and Shift
    const rosterGrid = {};

    assignments.forEach((row) => {
      const dateStr = toIsoDate(row.date || row.Date);
      const name = mapName(row.name || row.Name || '');
      const shiftVal = row.shift || row.Shift;

      if (!dateStr || !name || !shiftVal) return;

      const shiftRaw = String(shiftVal).trim().toUpperCase();

      let shiftCol = '';
      if (shiftRaw === 'EP_OFFICE_HOUR') shiftCol = 'EP_OFFICE_HOUR';
      else if (shiftRaw === 'EP_ONCALL') shiftCol = 'EP_ONCALL';
      else if (shiftRaw === 'AM' || shiftRaw.startsWith('AM')) shiftCol = 'AM';
      else if (shiftRaw === 'PM' || shiftRaw.startsWith('PM')) shiftCol = 'PM';
      else if (isNightShift(shiftRaw)) shiftCol = 'NIGHT';

      if (shiftCol) {
        if (!rosterGrid[dateStr]) {
          rosterGrid[dateStr] = { AM: [], PM: [], NIGHT: [], EP_OFFICE_HOUR: [], EP_ONCALL: [] };
        }
        if (!rosterGrid[dateStr][shiftCol].includes(name)) {
          rosterGrid[dateStr][shiftCol].push(name);
        }
      }
    });

    // Build Table HTML
    let tableHtml = `
      <div class="roster-card">
        <div class="roster-table-wrapper">
          <table class="roster-table">
            <thead>
              <tr class="header-row-1">
                <th rowspan="2" class="col-date">DATE</th>
                <th rowspan="2" class="col-day">DAY</th>
                <th colspan="3">MEDICAL OFFICER</th>
                <th colspan="2" class="ep-header-bg-1">EMERGENCY PHYSICIAN</th>
              </tr>
              <tr class="header-row-2">
                <th class="col-shift">AM</th>
                <th class="col-shift">PM</th>
                <th class="col-shift">NIGHT</th>
                <th class="col-ep ep-header-bg-2">OFFICE HOUR</th>
                <th class="col-ep ep-header-bg-2">ON CALL</th>
              </tr>
            </thead>
            <tbody>
    `;

    const systemTodayStr = toIsoDate(new Date());
    let mobileAgendaHtml = '';

    function renderDoctorChips(doctors, isEp = false) {
      if (!doctors || doctors.length === 0) {
        return `<span class="empty-cell-dash">-</span>`;
      }

      return doctors.map((doc) => {
        const isMatch = searchQuery && doc.toLowerCase().includes(searchQuery);
        const highlightClass = isMatch ? ' highlighted' : '';

        if (!isEp) {
          return `
            <span class="doctor-chip${highlightClass}">
              <span>${escapeHtml(doc)}</span>
            </span>
          `;
        }

        const trimmed = doc.trim();
        const docUpper = trimmed.toUpperCase();
        let formattedName = `<span>${escapeHtml(trimmed)}</span>`;
        if (docUpper.startsWith('DR. ')) {
          formattedName = `<span>DR. </span><br><span>${escapeHtml(trimmed.substring(4).trim())}</span>`;
        } else if (docUpper.startsWith('DR ')) {
          formattedName = `<span>DR </span><br><span>${escapeHtml(trimmed.substring(3).trim())}</span>`;
        }

        return `
          <span class="doctor-chip ep-doctor-chip${highlightClass}">
            ${formattedName}
          </span>
        `;
      }).join('');
    }

    daysList.forEach(({ dayNum, dayName, dateStr }) => {
      const isWeekend = dayName === 'SAT' || dayName === 'SUN';
      const isToday = dateStr === systemTodayStr;
      const holidayName = holidays[dateStr] || '';
      const escapedHoliday = escapeHtml(holidayName);
      const isHoliday = !!holidayName;

      let rowClass = '';
      if (isToday) rowClass = 'row-today';
      else if (isHoliday) rowClass = 'row-holiday';
      else if (isWeekend) rowClass = 'row-weekend';

      const dayAssignments = rosterGrid[dateStr] || { AM: [], PM: [], NIGHT: [], EP_OFFICE_HOUR: [], EP_ONCALL: [] };

      mobileAgendaHtml += `
        <article class="roster-agenda-row ${rowClass}">
          <div class="roster-agenda-date">
            <span class="agenda-day-num">${dayNum}</span>
            <span class="agenda-day-name" title="${escapedHoliday}">${dayName}</span>
            ${isToday ? '<span class="today-label">TODAY</span>' : ''}
            ${isHoliday ? `<span class="holiday-label" title="${escapedHoliday}">${escapedHoliday}</span>` : ''}
          </div>
          <div class="roster-agenda-shifts">
            <div class="agenda-shift"><span class="agenda-shift-label">AM</span><div class="doctor-chips-container">${renderDoctorChips(dayAssignments.AM)}</div></div>
            <div class="agenda-shift"><span class="agenda-shift-label">PM</span><div class="doctor-chips-container">${renderDoctorChips(dayAssignments.PM)}</div></div>
            <div class="agenda-shift"><span class="agenda-shift-label">N</span><div class="doctor-chips-container">${renderDoctorChips(dayAssignments.NIGHT)}</div></div>
            <div class="agenda-shift ep-agenda-shift"><span class="agenda-shift-label">EP OH</span><div class="doctor-chips-container">${renderDoctorChips(dayAssignments.EP_OFFICE_HOUR, true)}</div></div>
            <div class="agenda-shift ep-agenda-shift"><span class="agenda-shift-label">EP OC</span><div class="doctor-chips-container">${renderDoctorChips(dayAssignments.EP_ONCALL, true)}</div></div>
          </div>
        </article>
      `;

      tableHtml += `<tr class="${rowClass}">`;

      // Date Cell
      tableHtml += `<td class="col-date">`;
      tableHtml += `<span>${dayNum}</span>`;
      if (isToday) {
        tableHtml += `<span class="today-label">TODAY</span>`;
      } else if (isHoliday) {
        tableHtml += `<span class="holiday-label" title="${escapedHoliday}">PH</span>`;
      }
      tableHtml += `</td>`;

      // Day Cell
      tableHtml += `<td class="col-day" title="${escapedHoliday}">`;
      tableHtml += `<span>${dayName}</span>`;
      if (isHoliday) {
        tableHtml += `<span class="holiday-label" title="${escapedHoliday}">${escapedHoliday}</span>`;
      }
      tableHtml += `</td>`;

      // MO Shifts (AM, PM, NIGHT)
      ['AM', 'PM', 'NIGHT'].forEach((shiftKey) => {
        tableHtml += `<td><div class="doctor-chips-container">`;
        const doctors = dayAssignments[shiftKey];
        if (doctors && doctors.length > 0) {
          doctors.forEach((doc) => {
            tableHtml += renderDoctorChips([doc]);
          });
        } else {
          tableHtml += `<span class="empty-cell-dash">-</span>`;
        }
        tableHtml += `</div></td>`;
      });

      // EP Shifts (EP_OFFICE_HOUR, EP_ONCALL)
      ['EP_OFFICE_HOUR', 'EP_ONCALL'].forEach((shiftKey) => {
        tableHtml += `<td class="ep-cell"><div class="doctor-chips-container">`;
        const doctors = dayAssignments[shiftKey];
        if (doctors && doctors.length > 0) {
          doctors.forEach((doc) => {
            tableHtml += renderDoctorChips([doc], true);
          });
        } else {
          tableHtml += `<span class="empty-cell-dash">-</span>`;
        }
        tableHtml += `</div></td>`;
      });

      tableHtml += `</tr>`;
    });

    tableHtml += `
            </tbody>
          </table>
        </div>
        <div class="roster-mobile-agenda">
          ${mobileAgendaHtml}
        </div>
      </div>
    `;

    if (tableContainer) {
      tableContainer.innerHTML = tableHtml;
    }
  }
});
