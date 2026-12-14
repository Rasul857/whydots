(() => {
  'use strict';

  // ==========================================
  // 1. CONSTANTS & CONFIGURATION
  // ==========================================
  const AUTH_CREDS = {
    username: 'rasul',
    password: '1111',
  };

  const AUTH_SESSION_KEY = 'whydots_auth_session_v1';
  const AUTH_LOCAL_KEY = 'whydots_auth_remember_v1';
  const DATA_STORAGE_KEY = 'whydots_attendance_data_v1';

  const COURSES = {
    ai: {
      id: 'ai',
      name: 'AI',
      fullName: "AI (Sun'iy intellekt)",
      durationMonths: 3,
      durationLabel: '3 oylik kurs',
      badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      accentBg: 'bg-indigo-600',
      accentLight: 'bg-indigo-50 text-indigo-600',
      barClass: 'bg-indigo-600',
    },
    fullstack: {
      id: 'fullstack',
      name: 'Full-Stack',
      fullName: 'Full-Stack Dasturlash',
      durationMonths: 12,
      durationLabel: '12 oylik kurs',
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      accentBg: 'bg-emerald-600',
      accentLight: 'bg-emerald-50 text-emerald-600',
      barClass: 'bg-emerald-600',
    },
  };

  // Ordered Monday -> Sunday for UI display, mapped to JS Date.getDay() (0=Sun..6=Sat)
  const WEEKDAYS = [
    { day: 1, short: 'Du', full: 'Dushanba' },
    { day: 2, short: 'Se', full: 'Seshanba' },
    { day: 3, short: 'Ch', full: 'Chorshanba' },
    { day: 4, short: 'Pa', full: 'Payshanba' },
    { day: 5, short: 'Ju', full: 'Juma' },
    { day: 6, short: 'Sh', full: 'Shanba' },
    { day: 0, short: 'Ya', full: 'Yakshanba' },
  ];

  const MONTHS_UZ_SHORT = [
    'yan', 'fev', 'mar', 'apr', 'may', 'iyn',
    'iyl', 'avg', 'sen', 'okt', 'noy', 'dek',
  ];

  const MONTHS_UZ_FULL = [
    'Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun',
    'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr',
  ];

  // ==========================================
  // 2. STATE
  // ==========================================
  const state = {
    isAuthenticated: false,
    data: { groups: [] },
    activeGroupId: null, // null = groups overview, string = group detail
    activeMonthIndex: 0, // 0 = 1-oy, 1 = 2-oy ...
    courseFilter: 'all', // 'all' | 'ai' | 'fullstack'
    groupSearch: '',
    studentSearch: '',
    quickDateStr: null, // selected date for quick daily attendance panel
  };

  // ==========================================
  // 3. UTILITIES (DATE, ESCAPE, ID, TOAST)
  // ==========================================
  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function parseLocalDate(dateStr) {
    if (!dateStr || typeof dateStr !== 'string') return new Date();
    const parts = dateStr.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return new Date();
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function formatLocalDate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function getTodayStr() {
    return formatLocalDate(new Date());
  }

  function addMonthsSafe(date, months) {
    const d = new Date(date.getFullYear(), date.getMonth() + months, date.getDate());
    // Clamp if month overflowed (e.g., Jan 31 + 1 month -> Feb 28)
    const targetMonth = (date.getMonth() + months) % 12;
    const normalizedTarget = targetMonth < 0 ? targetMonth + 12 : targetMonth;
    if (d.getMonth() !== normalizedTarget) {
      d.setDate(0);
    }
    return d;
  }

  function formatDisplayDate(dateStr) {
    const d = parseLocalDate(dateStr);
    return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
  }

  function formatShortUzDate(dateStr) {
    const d = parseLocalDate(dateStr);
    return `${d.getDate()}-${MONTHS_UZ_SHORT[d.getMonth()]}`;
  }

  function formatFullUzDate(date) {
    return `${date.getDate()}-${MONTHS_UZ_FULL[date.getMonth()].toLowerCase()}, ${date.getFullYear()}`;
  }

  function getWeekdayInfo(dayNum) {
    return WEEKDAYS.find((w) => w.day === dayNum) || WEEKDAYS[0];
  }

  function formatGroupDays(days) {
    const ordered = WEEKDAYS.filter((w) => days.includes(w.day));
    return ordered.map((w) => w.short).join(' · ');
  }

  function formatTimeRange(startTime, endTime) {
    if (startTime && endTime) return `${startTime} — ${endTime}`;
    return startTime || endTime || 'Belgilanmagan';
  }

  /**
   * Generates all scheduled lesson dates for a 1-month window
   * starting from group.startDate + monthIndex months.
   */
  function getMonthLessons(group, monthIndex = 0) {
    const baseDate = parseLocalDate(group.startDate);
    const periodStart = addMonthsSafe(baseDate, monthIndex);
    const nextPeriodStart = addMonthsSafe(baseDate, monthIndex + 1);
    const periodEnd = new Date(nextPeriodStart.getFullYear(), nextPeriodStart.getMonth(), nextPeriodStart.getDate() - 1);

    const todayStr = getTodayStr();
    const lessons = [];
    const cursor = new Date(periodStart.getFullYear(), periodStart.getMonth(), periodStart.getDate());

    while (cursor <= periodEnd) {
      const dayNum = cursor.getDay();
      if (Array.isArray(group.days) && group.days.includes(dayNum)) {
        const dateStr = formatLocalDate(cursor);
        const wInfo = getWeekdayInfo(dayNum);
        lessons.push({
          dateStr,
          dayNum,
          weekdayShort: wInfo.short,
          weekdayFull: wInfo.full,
          dayOfMonth: cursor.getDate(),
          monthShort: MONTHS_UZ_SHORT[cursor.getMonth()],
          timeLabel: formatTimeRange(group.startTime, group.endTime),
          startTime: group.startTime || '',
          isToday: dateStr === todayStr,
          isPast: dateStr < todayStr,
          isFuture: dateStr > todayStr,
        });
      }
      cursor.setDate(cursor.getDate() + 1);
    }

    return {
      periodStartStr: formatLocalDate(periodStart),
      periodEndStr: formatLocalDate(periodEnd),
      lessons,
    };
  }

  function showToast(message, type = 'success') {
    const root = document.getElementById('toast-root');
    if (!root) return;

    const styles = {
      success: 'bg-slate-900 text-white border-slate-800',
      error: 'bg-rose-600 text-white border-rose-700',
      info: 'bg-indigo-600 text-white border-indigo-700',
    };

    const icons = {
      success: '<svg class="w-4 h-4 text-emerald-400 shrink-0" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5"/></svg>',
      error: '<svg class="w-4 h-4 text-white shrink-0" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z"/></svg>',
      info: '<svg class="w-4 h-4 text-indigo-200 shrink-0" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z"/></svg>',
    };

    const toast = document.createElement('div');
    toast.className = `pointer-events-auto animate-panel flex items-center gap-2.5 px-4 py-3 rounded-xl border shadow-xl text-sm font-medium ${styles[type] || styles.success}`;
    toast.innerHTML = `${icons[type] || icons.success}<span>${escapeHtml(message)}</span>`;
    root.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(6px)';
      toast.style.transition = 'all 180ms ease';
      setTimeout(() => toast.remove(), 200);
    }, 2800);
  }

  // ==========================================
  // 4. STORAGE & INITIAL SEED
  // ==========================================
  function createSeedData() {
    const today = new Date();
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const monthStartStr = formatLocalDate(monthStart);
    const todayStr = formatLocalDate(today);

    const aiGroup = {
      id: uid('grp'),
      name: 'AI-01',
      courseId: 'ai',
      startDate: monthStartStr,
      days: [1, 3, 5], // Du, Ch, Ju
      startTime: '14:00',
      endTime: '16:00',
      teacher: 'Rasul',
      room: '1-xona',
      createdAt: new Date().toISOString(),
      students: [
        { id: 'stu_demo_1', fullName: 'Azizbek Karimov', phone: '+998 90 123 45 67', note: '', createdAt: new Date().toISOString() },
        { id: 'stu_demo_2', fullName: 'Madina Alimova', phone: '+998 91 456 78 90', note: '', createdAt: new Date().toISOString() },
        { id: 'stu_demo_3', fullName: 'Sardorbek Tursunov', phone: '+998 93 777 12 34', note: '', createdAt: new Date().toISOString() },
        { id: 'stu_demo_4', fullName: 'Dilnoza Rahimova', phone: '+998 99 811 22 33', note: '', createdAt: new Date().toISOString() },
      ],
      attendance: {},
    };

    const fsGroup = {
      id: uid('grp'),
      name: 'FS-01',
      courseId: 'fullstack',
      startDate: monthStartStr,
      days: [2, 4, 6], // Se, Pa, Sh
      startTime: '18:30',
      endTime: '20:30',
      teacher: 'Rasul',
      room: '2-xona',
      createdAt: new Date().toISOString(),
      students: [
        { id: 'stu_demo_5', fullName: 'Javohir Abdullayev', phone: '+998 94 321 00 11', note: '', createdAt: new Date().toISOString() },
        { id: 'stu_demo_6', fullName: 'Muslima Qodirova', phone: '+998 97 555 44 33', note: '', createdAt: new Date().toISOString() },
        { id: 'stu_demo_7', fullName: 'Bekzod Sobirov', phone: '+998 90 909 88 77', note: '', createdAt: new Date().toISOString() },
      ],
      attendance: {},
    };

    // Pre-fill past lesson days up to yesterday so user immediately sees realistic 1-month data
    [aiGroup, fsGroup].forEach((grp) => {
      const { lessons } = getMonthLessons(grp, 0);
      lessons.forEach((lesson, idx) => {
        if (lesson.dateStr < todayStr) {
          grp.attendance[lesson.dateStr] = {};
          grp.students.forEach((stu, sIdx) => {
            // Mostly present, occasional absent
            const isAbsent = (idx + sIdx) % 5 === 2;
            grp.attendance[lesson.dateStr][stu.id] = isAbsent ? 'absent' : 'present';
          });
        }
      });
    });

    return { groups: [aiGroup, fsGroup] };
  }

  function loadData() {
    try {
      const raw = localStorage.getItem(DATA_STORAGE_KEY);
      if (raw === null) {
        const seed = createSeedData();
        localStorage.setItem(DATA_STORAGE_KEY, JSON.stringify(seed));
        state.data = seed;
        return;
      }
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.groups)) {
        state.data = parsed;
      } else {
        state.data = { groups: [] };
      }
    } catch (err) {
      console.error('Ma\'lumotlarni yuklashda xatolik:', err);
      state.data = { groups: [] };
    }
  }

  function saveData() {
    try {
      localStorage.setItem(DATA_STORAGE_KEY, JSON.stringify(state.data));
    } catch (err) {
      console.error('Saqlashda xatolik:', err);
      showToast('Ma\'lumotlarni saqlashda xatolik yuz berdi', 'error');
    }
  }

  // ==========================================
  // 5. AUTHENTICATION
  // ==========================================
  function checkExistingSession() {
    const token = sessionStorage.getItem(AUTH_SESSION_KEY) || localStorage.getItem(AUTH_LOCAL_KEY);
    return token === 'whydots_rasul_authenticated';
  }

  function login(username, password, remember) {
    if (username.trim().toLowerCase() === AUTH_CREDS.username && password === AUTH_CREDS.password) {
      const token = 'whydots_rasul_authenticated';
      sessionStorage.setItem(AUTH_SESSION_KEY, token);
      if (remember) {
        localStorage.setItem(AUTH_LOCAL_KEY, token);
      } else {
        localStorage.removeItem(AUTH_LOCAL_KEY);
      }
      state.isAuthenticated = true;
      loadData();
      mountAuthenticatedApp();
      showToast('Xush kelibsiz, Rasul!');
      return true;
    }
    return false;
  }

  function logout() {
    sessionStorage.removeItem(AUTH_SESSION_KEY);
    localStorage.removeItem(AUTH_LOCAL_KEY);
    state.isAuthenticated = false;
    state.activeGroupId = null;
    state.activeMonthIndex = 0;

    const appRoot = document.getElementById('app-root');
    appRoot.innerHTML = '';
    appRoot.classList.add('hidden');

    closeModal();

    const loginScreen = document.getElementById('login-screen');
    loginScreen.classList.remove('hidden');
    document.getElementById('login-username').value = '';
    document.getElementById('login-password').value = '';
    document.getElementById('login-error').classList.add('hidden');
    document.getElementById('login-username').focus();
  }

  function mountAuthenticatedApp() {
    document.getElementById('login-screen').classList.add('hidden');
    const appRoot = document.getElementById('app-root');
    appRoot.classList.remove('hidden');
    renderApp();
  }

  // ==========================================
  // 6. ATTENDANCE & STATS CALCULATIONS
  // ==========================================
  function getAttendanceStats(group, monthIndex = 0) {
    const { lessons } = getMonthLessons(group, monthIndex);
    const students = group.students || [];
    let presentCount = 0;
    let absentCount = 0;
    let markedCells = 0;

    lessons.forEach((lesson) => {
      const dayRecord = (group.attendance && group.attendance[lesson.dateStr]) || {};
      students.forEach((stu) => {
        const status = dayRecord[stu.id];
        if (status === 'present') {
          presentCount += 1;
          markedCells += 1;
        } else if (status === 'absent') {
          absentCount += 1;
          markedCells += 1;
        }
      });
    });

    const rate = markedCells > 0 ? Math.round((presentCount / markedCells) * 100) : null;
    return {
      totalLessons: lessons.length,
      presentCount,
      absentCount,
      markedCells,
      rate,
    };
  }

  function getStudentMonthStats(group, studentId, lessons) {
    let present = 0;
    let absent = 0;
    lessons.forEach((lesson) => {
      const status = group.attendance?.[lesson.dateStr]?.[studentId];
      if (status === 'present') present += 1;
      else if (status === 'absent') absent += 1;
    });
    const marked = present + absent;
    const rate = marked > 0 ? Math.round((present / marked) * 100) : null;
    return { present, absent, marked, rate };
  }

  function getDayStats(group, dateStr) {
    const students = group.students || [];
    const dayRecord = group.attendance?.[dateStr] || {};
    let present = 0;
    let absent = 0;
    students.forEach((stu) => {
      if (dayRecord[stu.id] === 'present') present += 1;
      else if (dayRecord[stu.id] === 'absent') absent += 1;
    });
    return { present, absent, total: students.length };
  }

  function setAttendanceStatus(groupId, dateStr, studentId, status) {
    const group = state.data.groups.find((g) => g.id === groupId);
    if (!group) return;
    if (!group.attendance) group.attendance = {};
    if (!group.attendance[dateStr]) group.attendance[dateStr] = {};

    if (!status) {
      delete group.attendance[dateStr][studentId];
      if (Object.keys(group.attendance[dateStr]).length === 0) {
        delete group.attendance[dateStr];
      }
    } else {
      group.attendance[dateStr][studentId] = status;
    }
    saveData();
    renderApp();
  }

  function cycleAttendanceStatus(groupId, dateStr, studentId) {
    const group = state.data.groups.find((g) => g.id === groupId);
    if (!group) return;
    const current = group.attendance?.[dateStr]?.[studentId];
    // Cycle: unmarked -> present (Bor) -> absent (Yo'q) -> unmarked
    const next = !current ? 'present' : current === 'present' ? 'absent' : null;
    setAttendanceStatus(groupId, dateStr, studentId, next);
  }

  function markAllForDate(groupId, dateStr, status) {
    const group = state.data.groups.find((g) => g.id === groupId);
    if (!group || !group.students.length) return;
    if (!group.attendance) group.attendance = {};

    if (!status) {
      delete group.attendance[dateStr];
      saveData();
      renderApp();
      showToast(`${formatShortUzDate(dateStr)} sanasi davomati tozalandi`, 'info');
      return;
    }

    if (!group.attendance[dateStr]) group.attendance[dateStr] = {};
    group.students.forEach((stu) => {
      group.attendance[dateStr][stu.id] = status;
    });
    saveData();
    renderApp();
    showToast(
      status === 'present'
        ? `${formatShortUzDate(dateStr)}: barcha o'quvchilar "Bor" qilindi`
        : `${formatShortUzDate(dateStr)}: barcha o'quvchilar "Yo'q" qilindi`
    );
  }

  // ==========================================
  // 7. MAIN APP RENDERER
  // ==========================================
  function renderApp() {
    if (!state.isAuthenticated) return;
    const appRoot = document.getElementById('app-root');

    const activeGroup = state.activeGroupId
      ? state.data.groups.find((g) => g.id === state.activeGroupId)
      : null;

    if (state.activeGroupId && !activeGroup) {
      state.activeGroupId = null;
    }

    appRoot.innerHTML = `
      ${renderHeader(activeGroup)}
      <main class="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        ${activeGroup ? renderGroupDetailView(activeGroup) : renderDashboardView()}
      </main>
      <footer class="border-t border-slate-200/80 bg-white/70 py-4 px-4 sm:px-6">
        <div class="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <div class="flex items-center gap-2">
            <span class="font-bold text-slate-700">whydots</span>
            <span>·</span>
            <span>O'quv markazi davomat tizimi</span>
          </div>
          <div class="flex items-center gap-3">
            <span>AI (3 oylik)</span>
            <span>·</span>
            <span>Full-Stack (12 oylik)</span>
          </div>
        </div>
      </footer>
    `;

    bindAppEvents(activeGroup);
  }

  function renderHeader(activeGroup) {
    const todayFormatted = formatFullUzDate(new Date());
    return `
      <header class="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <button type="button" data-action="go-home" class="flex items-center gap-2.5 group focus:outline-none">
              <svg class="w-9 h-9 shrink-0 transition-transform group-hover:scale-105" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
                <rect width="36" height="36" rx="10" fill="url(#whydots-grad-nav)" />
                <circle cx="11.5" cy="14" r="3.2" fill="#FFFFFF" />
                <circle cx="24.5" cy="14" r="3.2" fill="#A5F3FC" />
                <circle cx="18" cy="24" r="3.6" fill="#34D399" />
                <defs>
                  <linearGradient id="whydots-grad-nav" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
                    <stop stop-color="#4F46E5" />
                    <stop offset="1" stop-color="#0F172A" />
                  </linearGradient>
                </defs>
              </svg>
              <div class="text-left">
                <div class="flex items-center gap-2">
                  <span class="text-lg font-extrabold tracking-tight text-slate-900">whydots</span>
                  <span class="hidden md:inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600">Davomat</span>
                </div>
                <p class="hidden sm:block text-[11px] text-slate-500 leading-none mt-0.5">${escapeHtml(todayFormatted)}</p>
              </div>
            </button>

            ${activeGroup ? `
              <div class="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-200 min-w-0">
                <button type="button" data-action="go-home" class="text-xs font-semibold text-slate-500 hover:text-slate-900 transition">Guruhlar</button>
                <svg class="w-3.5 h-3.5 text-slate-400 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                </svg>
                <span class="text-xs font-bold text-slate-900 truncate">${escapeHtml(activeGroup.name)}</span>
              </div>
            ` : ''}
          </div>

          <div class="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              data-action="open-create-group"
              class="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold shadow-sm shadow-indigo-600/20 transition"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
              <span class="hidden sm:inline">Yangi guruh</span>
              <span class="sm:hidden">Guruh</span>
            </button>

            <button
              type="button"
              data-action="open-backup-modal"
              title="Zaxira nusxa (Export / Import)"
              class="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 transition"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75m16.5 0c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125" />
              </svg>
            </button>

            <div class="hidden md:flex items-center gap-2 pl-2 border-l border-slate-200">
              <div class="w-8 h-8 rounded-full bg-slate-900 text-white flex items-center justify-center text-xs font-bold">R</div>
              <div class="text-left leading-tight">
                <div class="text-xs font-bold text-slate-900">Rasul</div>
                <div class="text-[11px] text-slate-500">Administrator</div>
              </div>
            </div>

            <button
              type="button"
              data-action="logout"
              title="Tizimdan chiqish"
              class="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-600 hover:text-rose-600 text-xs font-semibold transition"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9" />
              </svg>
              <span class="hidden sm:inline">Chiqish</span>
            </button>
          </div>
        </div>
      </header>
    `;
  }

  // ==========================================
  // 8. DASHBOARD VIEW (GROUPS OVERVIEW)
  // ==========================================
  function renderDashboardView() {
    const groups = state.data.groups;
    const totalGroups = groups.length;
    const totalStudents = groups.reduce((acc, g) => acc + (g.students?.length || 0), 0);
    const aiGroups = groups.filter((g) => g.courseId === 'ai');
    const fsGroups = groups.filter((g) => g.courseId === 'fullstack');
    const aiStudents = aiGroups.reduce((acc, g) => acc + (g.students?.length || 0), 0);
    const fsStudents = fsGroups.reduce((acc, g) => acc + (g.students?.length || 0), 0);

    const filteredGroups = groups.filter((g) => {
      const matchesCourse = state.courseFilter === 'all' || g.courseId === state.courseFilter;
      const q = state.groupSearch.trim().toLowerCase();
      const matchesSearch =
        !q ||
        g.name.toLowerCase().includes(q) ||
        (g.teacher || '').toLowerCase().includes(q) ||
        (COURSES[g.courseId]?.name || '').toLowerCase().includes(q);
      return matchesCourse && matchesSearch;
    });

    return `
      <!-- Welcome & Quick Action Banner -->
      <section class="mb-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">Guruhlar va Davomat</h1>
          <p class="text-sm text-slate-500 mt-1">
            Yangi guruh oching, o'quvchi qo'shing va 1 oylik jadval asosida davomatni belgilang.
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            data-action="open-create-group"
            class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold shadow-sm transition"
          >
            <svg class="w-4 h-4 text-emerald-400" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
            </svg>
            <span>Gruppa ochish</span>
          </button>
        </div>
      </section>

      <!-- Stats Cards -->
      <section class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-7">
        <div class="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <div class="flex items-center justify-between">
            <span class="text-xs font-semibold uppercase tracking-wider text-slate-400">Jami guruhlar</span>
            <span class="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z" />
              </svg>
            </span>
          </div>
          <div class="mt-3 flex items-baseline gap-2">
            <span class="text-3xl font-extrabold text-slate-900 font-mono-num">${totalGroups}</span>
            <span class="text-xs text-slate-500">ta faol guruh</span>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm">
          <div class="flex items-center justify-between">
            <span class="text-xs font-semibold uppercase tracking-wider text-slate-400">Jami o'quvchilar</span>
            <span class="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z" />
              </svg>
            </span>
          </div>
          <div class="mt-3 flex items-baseline gap-2">
            <span class="text-3xl font-extrabold text-slate-900 font-mono-num">${totalStudents}</span>
            <span class="text-xs text-slate-500">ta o'quvchi</span>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-indigo-100 p-5 shadow-sm">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold uppercase tracking-wider text-indigo-600">AI · 3 oylik kurs</span>
            <span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">3 oy</span>
          </div>
          <div class="mt-3 flex items-baseline gap-2">
            <span class="text-3xl font-extrabold text-slate-900 font-mono-num">${aiGroups.length}</span>
            <span class="text-xs text-slate-500">guruh · ${aiStudents} o'quvchi</span>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-emerald-100 p-5 shadow-sm">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold uppercase tracking-wider text-emerald-600">Full-Stack · 12 oylik</span>
            <span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">12 oy</span>
          </div>
          <div class="mt-3 flex items-baseline gap-2">
            <span class="text-3xl font-extrabold text-slate-900 font-mono-num">${fsGroups.length}</span>
            <span class="text-xs text-slate-500">guruh · ${fsStudents} o'quvchi</span>
          </div>
        </div>
      </section>

      <!-- Filter & Search Bar -->
      <section class="bg-white rounded-2xl border border-slate-200/80 p-3 sm:p-4 mb-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-1.5">
          ${renderFilterTab('all', `Barchasi (${groups.length})`)}
          ${renderFilterTab('ai', `AI · 3 oylik (${aiGroups.length})`)}
          ${renderFilterTab('fullstack', `Full-Stack · 12 oylik (${fsGroups.length})`)}
        </div>

        <div class="relative w-full md:w-72">
          <span class="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 pointer-events-none">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
            </svg>
          </span>
          <input
            id="group-search-input"
            type="text"
            value="${escapeHtml(state.groupSearch)}"
            placeholder="Guruh nomi bo'yicha qidirish..."
            class="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
          />
        </div>
      </section>

      <!-- Groups Grid -->
      ${filteredGroups.length === 0 ? renderEmptyGroupsState() : `
        <section class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          ${filteredGroups.map((g) => renderGroupCard(g)).join('')}
          <button
            type="button"
            data-action="open-create-group"
            class="group min-h-[220px] rounded-2xl border-2 border-dashed border-slate-300 hover:border-indigo-400 bg-white/60 hover:bg-indigo-50/40 p-6 flex flex-col items-center justify-center text-center transition"
          >
            <div class="w-12 h-12 rounded-2xl bg-slate-100 group-hover:bg-indigo-100 text-slate-500 group-hover:text-indigo-600 flex items-center justify-center mb-3 transition">
              <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
            </div>
            <span class="text-base font-bold text-slate-800 group-hover:text-indigo-700">Yangi guruh ochish</span>
            <span class="text-xs text-slate-500 mt-1">AI (3 oy) yoki Full-Stack (12 oy)</span>
          </button>
        </section>
      `}
    `;
  }

  function renderFilterTab(filterId, label) {
    const active = state.courseFilter === filterId;
    const cls = active
      ? 'bg-slate-900 text-white shadow-sm'
      : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900';
    return `
      <button
        type="button"
        data-action="filter-course"
        data-course="${filterId}"
        class="px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition ${cls}"
      >${escapeHtml(label)}</button>
    `;
  }

  function renderEmptyGroupsState() {
    const hasGroups = state.data.groups.length > 0;
    return `
      <div class="bg-white rounded-2xl border border-slate-200/80 p-10 text-center max-w-lg mx-auto my-6">
        <div class="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-4">
          <svg class="w-7 h-7" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
        </div>
        <h3 class="text-lg font-bold text-slate-900">
          ${hasGroups ? 'Mos keladigan guruh topilmadi' : 'Hozircha guruhlar mavjud emas'}
        </h3>
        <p class="text-sm text-slate-500 mt-1.5 mb-5">
          ${hasGroups
            ? 'Qidiruv yoki kurs filtrini o\'zgartirib ko\'ring.'
            : 'Birinchi guruhingizni oching, dars kunlari va soatini belgilang va o\'quvchilarni qo\'shing.'}
        </p>
        ${hasGroups ? `
          <button type="button" data-action="reset-filters" class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition">
            Filtrlarni tozalash
          </button>
        ` : `
          <button type="button" data-action="open-create-group" class="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition">
            + Birinchi guruhni ochish
          </button>
        `}
      </div>
    `;
  }

  function renderGroupCard(group) {
    const course = COURSES[group.courseId] || COURSES.ai;
    const stats = getAttendanceStats(group, 0);
    const studentCount = group.students?.length || 0;
    const rateDisplay = stats.rate !== null ? `${stats.rate}%` : 'Belgilanmagan';
    const rateWidth = stats.rate !== null ? stats.rate : 0;

    return `
      <article class="bg-white rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md hover:border-slate-300 transition flex flex-col justify-between overflow-hidden">
        <div class="p-5">
          <!-- Top badges -->
          <div class="flex items-start justify-between gap-2 mb-3">
            <span class="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold border ${course.badgeClass}">
              ${escapeHtml(course.name)} · ${escapeHtml(course.durationLabel)}
            </span>
            <div class="flex items-center gap-1">
              <button
                type="button"
                data-action="open-edit-group"
                data-group-id="${escapeHtml(group.id)}"
                title="Guruhni tahrirlash"
                class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z" />
                </svg>
              </button>
              <button
                type="button"
                data-action="confirm-delete-group"
                data-group-id="${escapeHtml(group.id)}"
                title="Guruhni o'chirish"
                class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
                </svg>
              </button>
            </div>
          </div>

          <!-- Group Name -->
          <h3 class="text-xl font-extrabold text-slate-900 tracking-tight mb-3">
            ${escapeHtml(group.name)}
          </h3>

          <!-- Schedule Info -->
          <div class="space-y-2 text-xs sm:text-sm text-slate-600">
            <div class="flex items-center gap-2">
              <svg class="w-4 h-4 text-slate-400 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
              </svg>
              <span class="font-semibold text-slate-800">${escapeHtml(formatGroupDays(group.days || []))}</span>
            </div>
            <div class="flex items-center gap-2">
              <svg class="w-4 h-4 text-slate-400 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span class="font-mono-num font-medium text-slate-700">${escapeHtml(formatTimeRange(group.startTime, group.endTime))}</span>
            </div>
            <div class="flex items-center gap-2">
              <svg class="w-4 h-4 text-slate-400 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
              </svg>
              <span><strong class="text-slate-900 font-mono-num">${studentCount}</strong> ta o'quvchi</span>
              <span class="text-slate-300">·</span>
              <span class="text-xs text-slate-500">Boshlangan: ${escapeHtml(formatDisplayDate(group.startDate))}</span>
            </div>
          </div>

          <!-- 1-month attendance progress -->
          <div class="mt-4 pt-3.5 border-t border-slate-100">
            <div class="flex items-center justify-between text-xs mb-1.5">
              <span class="font-medium text-slate-500">1-oy davomat (${stats.totalLessons} dars)</span>
              <span class="font-bold text-slate-800 font-mono-num">${escapeHtml(rateDisplay)}</span>
            </div>
            <div class="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div class="h-full rounded-full ${course.barClass} transition-all duration-300" style="width: ${rateWidth}%"></div>
            </div>
          </div>
        </div>

        <!-- Card Footer -->
        <div class="px-5 py-3 bg-slate-50/80 border-t border-slate-100 flex items-center justify-between gap-2">
          <span class="text-xs text-slate-500 truncate">
            ${group.room ? `${escapeHtml(group.room)}` : 'whydots'}
            ${group.teacher ? ` · ${escapeHtml(group.teacher)}` : ''}
          </span>
          <button
            type="button"
            data-action="open-group"
            data-group-id="${escapeHtml(group.id)}"
            class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white hover:bg-indigo-600 text-slate-800 hover:text-white border border-slate-200 hover:border-indigo-600 text-xs font-bold shadow-sm transition"
          >
            <span>Kirish &amp; Davomat</span>
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
            </svg>
          </button>
        </div>
      </article>
    `;
  }

  // ==========================================
  // 9. GROUP DETAIL VIEW (STUDENTS + 1-MONTH ATTENDANCE)
  // ==========================================
  function renderGroupDetailView(group) {
    const course = COURSES[group.courseId] || COURSES.ai;
    const totalMonths = course.durationMonths;
    if (state.activeMonthIndex >= totalMonths) {
      state.activeMonthIndex = 0;
    }

    const { periodStartStr, periodEndStr, lessons } = getMonthLessons(group, state.activeMonthIndex);
    const stats = getAttendanceStats(group, state.activeMonthIndex);
    const allStudents = group.students || [];
    const q = state.studentSearch.trim().toLowerCase();
    const visibleStudents = allStudents.filter((s) =>
      !q || s.fullName.toLowerCase().includes(q) || (s.phone || '').toLowerCase().includes(q)
    );

    // Pick default quick-attendance date: today if in lessons, else nearest past lesson, else first lesson
    const todayStr = getTodayStr();
    let quickDate = state.quickDateStr;
    if (!quickDate || !lessons.some((l) => l.dateStr === quickDate)) {
      const todayLesson = lessons.find((l) => l.isToday);
      const pastLessons = lessons.filter((l) => l.dateStr <= todayStr);
      quickDate = todayLesson
        ? todayLesson.dateStr
        : pastLessons.length > 0
          ? pastLessons[pastLessons.length - 1].dateStr
          : (lessons[0]?.dateStr || null);
      state.quickDateStr = quickDate;
    }

    return `
      <!-- Top Back & Group Info Banner -->
      <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          data-action="go-home"
          class="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold shadow-sm transition"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
          </svg>
          <span>Barcha guruhlar</span>
        </button>

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-action="export-csv"
            data-group-id="${escapeHtml(group.id)}"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold transition"
          >
            <svg class="w-4 h-4 text-emerald-600" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
            </svg>
            <span>CSV yuklash</span>
          </button>

          <button
            type="button"
            data-action="open-edit-group"
            data-group-id="${escapeHtml(group.id)}"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold transition"
          >
            <svg class="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z" />
            </svg>
            <span>Jadvalni tahrirlash</span>
          </button>
        </div>
      </div>

      <!-- Group Summary Header Card -->
      <section class="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-sm mb-6">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div>
            <div class="flex flex-wrap items-center gap-2.5 mb-2">
              <span class="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold border ${course.badgeClass}">
                ${escapeHtml(course.fullName)} · ${escapeHtml(course.durationLabel)}
              </span>
              ${group.room ? `<span class="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 text-slate-600">${escapeHtml(group.room)}</span>` : ''}
              ${group.teacher ? `<span class="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 text-slate-600">O'qituvchi: ${escapeHtml(group.teacher)}</span>` : ''}
            </div>
            <h1 class="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">${escapeHtml(group.name)}</h1>
            <div class="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-slate-600">
              <span class="inline-flex items-center gap-1.5">
                <svg class="w-4 h-4 text-indigo-500" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
                </svg>
                <strong class="text-slate-800">${escapeHtml(formatGroupDays(group.days || []))}</strong>
              </span>
              <span class="inline-flex items-center gap-1.5">
                <svg class="w-4 h-4 text-indigo-500" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <strong class="font-mono-num text-slate-800">${escapeHtml(formatTimeRange(group.startTime, group.endTime))}</strong>
              </span>
              <span class="inline-flex items-center gap-1.5">
                <span class="text-slate-400">Boshlangan:</span>
                <strong class="font-mono-num text-slate-800">${escapeHtml(formatDisplayDate(group.startDate))}</strong>
              </span>
            </div>
          </div>

          <!-- Month KPI Pills -->
          <div class="grid grid-cols-3 gap-3 shrink-0">
            <div class="rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 text-center">
              <div class="text-[11px] font-semibold uppercase text-slate-400">O'quvchilar</div>
              <div class="text-xl font-extrabold text-slate-900 font-mono-num mt-0.5">${allStudents.length}</div>
            </div>
            <div class="rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 text-center">
              <div class="text-[11px] font-semibold uppercase text-slate-400">Oydagi dars</div>
              <div class="text-xl font-extrabold text-slate-900 font-mono-num mt-0.5">${stats.totalLessons}</div>
            </div>
            <div class="rounded-xl bg-emerald-50 border border-emerald-200/70 px-3.5 py-2.5 text-center">
              <div class="text-[11px] font-semibold uppercase text-emerald-700">Davomat</div>
              <div class="text-xl font-extrabold text-emerald-700 font-mono-num mt-0.5">${stats.rate !== null ? `${stats.rate}%` : '—'}</div>
            </div>
          </div>
        </div>

        <!-- 1-Month Period Tabs (1-oy .. N-oy) -->
        <div class="mt-5 pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="flex items-center gap-1.5 overflow-x-auto pb-1">
            ${Array.from({ length: totalMonths }, (_, idx) => {
              const isSelected = idx === state.activeMonthIndex;
              return `
                <button
                  type="button"
                  data-action="select-month"
                  data-month-index="${idx}"
                  class="shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                    isSelected
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                  }"
                >${idx + 1}-oy</button>
              `;
            }).join('')}
          </div>
          <div class="text-xs font-semibold text-slate-500 font-mono-num shrink-0">
            Davr: ${escapeHtml(formatDisplayDate(periodStartStr))} — ${escapeHtml(formatDisplayDate(periodEndStr))}
          </div>
        </div>
      </section>

      <!-- Add Student Inline Form -->
      <section class="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-sm mb-6">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <div>
            <h2 class="text-base font-bold text-slate-900">Guruhga o'quvchi qo'shish</h2>
            <p class="text-xs text-slate-500">Ism-familiya va telefon raqamini kiritib tezkor qo'shing</p>
          </div>
        </div>
        <form id="add-student-form" data-group-id="${escapeHtml(group.id)}" class="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div class="sm:col-span-5">
            <input
              id="new-student-name"
              type="text"
              required
              placeholder="O'quvchi ism-familiyasi (masalan: Ali Valiyev)"
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
            />
          </div>
          <div class="sm:col-span-4">
            <input
              id="new-student-phone"
              type="tel"
              placeholder="Telefon (+998 90 123 45 67)"
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
            />
          </div>
          <div class="sm:col-span-3">
            <button
              type="submit"
              class="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition flex items-center justify-center gap-1.5"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M19 7.5v3m0 0v3m0-3h3m-3 0h-3m-2.25-4.125a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zM4 19.235v-.11a6.375 6.375 0 0112.75 0v.109A12.318 12.318 0 0110.374 21c-2.331 0-4.512-.645-6.374-1.766z" />
              </svg>
              <span>O'quvchi qo'shish</span>
            </button>
          </div>
        </form>
      </section>

      ${allStudents.length > 0 && lessons.length > 0 ? renderQuickDailyAttendance(group, lessons, quickDate) : ''}

      <!-- 1-Month Attendance Matrix -->
      <section class="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div class="p-4 sm:p-5 border-b border-slate-200/80 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 class="text-base sm:text-lg font-bold text-slate-900">
              ${state.activeMonthIndex + 1}-oy davomat jadvali
            </h2>
            <p class="text-xs text-slate-500 mt-0.5">
              Katakchani bosing: <span class="font-semibold text-emerald-600">Bor (✓)</span> → <span class="font-semibold text-rose-600">Yo'q (✕)</span> → Bo'sh. Dars vaqti: <span class="font-mono-num font-semibold text-slate-700">${escapeHtml(formatTimeRange(group.startTime, group.endTime))}</span>
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-2.5">
            <div class="relative w-full sm:w-56">
              <span class="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 pointer-events-none">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
                </svg>
              </span>
              <input
                id="student-search-input"
                type="text"
                value="${escapeHtml(state.studentSearch)}"
                placeholder="O'quvchi qidirish..."
                class="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50/70 text-xs sm:text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition"
              />
            </div>
          </div>
        </div>

        ${allStudents.length === 0 ? `
          <div class="p-10 text-center">
            <p class="text-sm font-semibold text-slate-700">Bu guruhda hali o'quvchilar yo'q</p>
            <p class="text-xs text-slate-500 mt-1">Yuqoridagi forma orqali birinchi o'quvchini qo'shing.</p>
          </div>
        ` : lessons.length === 0 ? `
          <div class="p-10 text-center">
            <p class="text-sm font-semibold text-slate-700">Tanlangan kunlar bo'yicha bu oyda dars topilmadi</p>
            <p class="text-xs text-slate-500 mt-1">"Jadvalni tahrirlash" orqali hafta kunlarini tekshiring.</p>
          </div>
        ` : `
          <div class="overflow-x-auto matrix-scroll">
            <table class="w-full border-collapse text-left">
              <thead>
                <tr class="bg-slate-50 border-b border-slate-200">
                  <th class="sticky-col bg-slate-50 px-4 py-3 text-xs font-bold uppercase tracking-wider text-slate-500 min-w-[230px] border-r border-slate-200">
                    O'quvchi (${visibleStudents.length})
                  </th>
                  ${lessons.map((lesson) => `
                    <th class="px-2 py-2.5 text-center min-w-[82px] border-r border-slate-100 ${lesson.isToday ? 'bg-indigo-50/80' : ''}">
                      <div class="flex flex-col items-center">
                        <span class="text-[10px] font-bold uppercase tracking-wider ${lesson.isToday ? 'text-indigo-600' : 'text-slate-400'}">
                          ${escapeHtml(lesson.weekdayShort)}${lesson.isToday ? ' · Bugun' : ''}
                        </span>
                        <span class="text-xs font-extrabold ${lesson.isToday ? 'text-indigo-900' : 'text-slate-800'} mt-0.5">
                          ${lesson.dayOfMonth}-${escapeHtml(lesson.monthShort)}
                        </span>
                        <span class="text-[10px] font-mono-num text-slate-400 mt-0.5">${escapeHtml(lesson.startTime || '')}</span>
                        <div class="mt-1.5 flex items-center gap-1">
                          <button
                            type="button"
                            data-action="mark-all-present"
                            data-group-id="${escapeHtml(group.id)}"
                            data-date="${escapeHtml(lesson.dateStr)}"
                            title="Shu kunda barchani Bor qilish"
                            class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 transition"
                          >✓</button>
                          <button
                            type="button"
                            data-action="clear-all-date"
                            data-group-id="${escapeHtml(group.id)}"
                            data-date="${escapeHtml(lesson.dateStr)}"
                            title="Shu kun davomatini tozalash"
                            class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-500 transition"
                          >↺</button>
                        </div>
                      </div>
                    </th>
                  `).join('')}
                  <th class="px-3 py-3 text-center text-xs font-bold uppercase tracking-wider text-slate-500 min-w-[96px] bg-slate-50">
                    Natija
                  </th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${visibleStudents.map((stu, idx) => {
                  const stuStats = getStudentMonthStats(group, stu.id, lessons);
                  return `
                    <tr class="hover:bg-slate-50/70 transition group">
                      <td class="sticky-col bg-white group-hover:bg-slate-50 px-4 py-2.5 border-r border-slate-200">
                        <div class="flex items-center justify-between gap-2">
                          <div class="min-w-0">
                            <div class="flex items-center gap-2">
                              <span class="text-xs font-mono-num text-slate-400 w-5 shrink-0">${idx + 1}.</span>
                              <span class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(stu.fullName)}</span>
                            </div>
                            ${stu.phone ? `<div class="text-[11px] text-slate-400 font-mono-num pl-7 truncate">${escapeHtml(stu.phone)}</div>` : ''}
                          </div>
                          <div class="flex items-center gap-0.5 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition shrink-0">
                            <button
                              type="button"
                              data-action="open-edit-student"
                              data-group-id="${escapeHtml(group.id)}"
                              data-student-id="${escapeHtml(stu.id)}"
                              title="Tahrirlash"
                              class="p-1 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition"
                            >
                              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z" />
                              </svg>
                            </button>
                            <button
                              type="button"
                              data-action="confirm-delete-student"
                              data-group-id="${escapeHtml(group.id)}"
                              data-student-id="${escapeHtml(stu.id)}"
                              title="O'chirish"
                              class="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                            >
                              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                              </svg>
                            </button>
                          </div>
                        </div>
                      </td>

                      ${lessons.map((lesson) => {
                        const status = group.attendance?.[lesson.dateStr]?.[stu.id];
                        let cellBtnClass = 'bg-slate-50 hover:bg-slate-100 text-slate-400 border-slate-200/80';
                        let cellLabel = '—';
                        if (status === 'present') {
                          cellBtnClass = 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-300 font-bold';
                          cellLabel = '✓ Bor';
                        } else if (status === 'absent') {
                          cellBtnClass = 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-300 font-bold';
                          cellLabel = '✕ Yo\'q';
                        }
                        return `
                          <td class="px-1.5 py-2 text-center border-r border-slate-100 ${lesson.isToday ? 'bg-indigo-50/30' : ''}">
                            <button
                              type="button"
                              data-action="cycle-attendance"
                              data-group-id="${escapeHtml(group.id)}"
                              data-date="${escapeHtml(lesson.dateStr)}"
                              data-student-id="${escapeHtml(stu.id)}"
                              class="w-full py-1.5 px-1 rounded-lg border text-xs transition active:scale-95 ${cellBtnClass}"
                            >${cellLabel}</button>
                          </td>
                        `;
                      }).join('')}

                      <td class="px-3 py-2 text-center">
                        <div class="inline-flex flex-col items-center">
                          <span class="text-xs font-extrabold font-mono-num ${
                            stuStats.rate === null
                              ? 'text-slate-400'
                              : stuStats.rate >= 80
                                ? 'text-emerald-600'
                                : stuStats.rate >= 50
                                  ? 'text-amber-600'
                                  : 'text-rose-600'
                          }">
                            ${stuStats.rate !== null ? `${stuStats.rate}%` : '—'}
                          </span>
                          <span class="text-[10px] font-mono-num text-slate-400">${stuStats.present}/${stuStats.marked || lessons.length}</span>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
              <tfoot>
                <tr class="bg-slate-50 border-t border-slate-200">
                  <td class="sticky-col bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-600 border-r border-slate-200">
                    Kelganlar soni
                  </td>
                  ${lessons.map((lesson) => {
                    const ds = getDayStats(group, lesson.dateStr);
                    return `
                      <td class="px-2 py-2.5 text-center border-r border-slate-100 text-xs font-mono-num ${lesson.isToday ? 'bg-indigo-50/70' : ''}">
                        <span class="font-bold text-emerald-700">${ds.present}</span><span class="text-slate-400">/${ds.total}</span>
                      </td>
                    `;
                  }).join('')}
                  <td class="px-3 py-2.5 text-center text-xs font-bold font-mono-num text-slate-700">
                    ${stats.rate !== null ? `${stats.rate}%` : '—'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        `}
      </section>
    `;
  }

  function renderQuickDailyAttendance(group, lessons, quickDate) {
    const selectedLesson = lessons.find((l) => l.dateStr === quickDate) || lessons[0];
    if (!selectedLesson) return '';
    const dayStats = getDayStats(group, selectedLesson.dateStr);

    return `
      <section class="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-sm mb-6">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div class="flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div>
              <h2 class="text-base font-bold text-slate-900">Tezkor davomat (Bor / Yo'q)</h2>
              <p class="text-xs text-slate-500">
                ${escapeHtml(selectedLesson.weekdayFull)}, ${escapeHtml(formatDisplayDate(selectedLesson.dateStr))} · ${escapeHtml(selectedLesson.timeLabel)}
                · Keldi: <strong class="text-emerald-600 font-mono-num">${dayStats.present}</strong>/${dayStats.total}
              </p>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <select
              id="quick-date-select"
              class="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs sm:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            >
              ${lessons.map((l) => `
                <option value="${escapeHtml(l.dateStr)}" ${l.dateStr === selectedLesson.dateStr ? 'selected' : ''}>
                  ${l.dayOfMonth}-${escapeHtml(l.monthShort)} (${escapeHtml(l.weekdayShort)})${l.isToday ? ' — Bugun' : ''}
                </option>
              `).join('')}
            </select>

            <button
              type="button"
              data-action="mark-all-present"
              data-group-id="${escapeHtml(group.id)}"
              data-date="${escapeHtml(selectedLesson.dateStr)}"
              class="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold transition"
            >
              Hammasini Bor qilish
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          ${group.students.map((stu, idx) => {
            const status = group.attendance?.[selectedLesson.dateStr]?.[stu.id];
            const isPresent = status === 'present';
            const isAbsent = status === 'absent';
            return `
              <div class="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border ${
                isPresent
                  ? 'border-emerald-200 bg-emerald-50/40'
                  : isAbsent
                    ? 'border-rose-200 bg-rose-50/40'
                    : 'border-slate-200 bg-slate-50/50'
              }">
                <div class="min-w-0">
                  <div class="text-sm font-semibold text-slate-900 truncate">
                    <span class="text-xs font-mono-num text-slate-400 mr-1">${idx + 1}.</span>
                    ${escapeHtml(stu.fullName)}
                  </div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-action="set-attendance"
                    data-group-id="${escapeHtml(group.id)}"
                    data-date="${escapeHtml(selectedLesson.dateStr)}"
                    data-student-id="${escapeHtml(stu.id)}"
                    data-status="${isPresent ? '' : 'present'}"
                    class="px-2.5 py-1 rounded-lg text-xs font-bold border transition ${
                      isPresent
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                        : 'bg-white hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 border-slate-200'
                    }"
                  >Bor</button>
                  <button
                    type="button"
                    data-action="set-attendance"
                    data-group-id="${escapeHtml(group.id)}"
                    data-date="${escapeHtml(selectedLesson.dateStr)}"
                    data-student-id="${escapeHtml(stu.id)}"
                    data-status="${isAbsent ? '' : 'absent'}"
                    class="px-2.5 py-1 rounded-lg text-xs font-bold border transition ${
                      isAbsent
                        ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                        : 'bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 border-slate-200'
                    }"
                  >Yo'q</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </section>
    `;
  }

  // ==========================================
  // 10. MODALS (CREATE/EDIT GROUP, EDIT STUDENT, DELETE, BACKUP)
  // ==========================================
  function openModal(html) {
    const modalRoot = document.getElementById('modal-root');
    modalRoot.innerHTML = `
      <div class="fixed inset-0 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto" data-modal-backdrop="true">
        <div class="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 animate-panel my-auto" onclick="event.stopPropagation()">
          ${html}
        </div>
      </div>
    `;
    modalRoot.classList.remove('hidden');

    const backdrop = modalRoot.querySelector('[data-modal-backdrop]');
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal();
    });
  }

  function closeModal() {
    const modalRoot = document.getElementById('modal-root');
    if (!modalRoot) return;
    modalRoot.innerHTML = '';
    modalRoot.classList.add('hidden');
  }

  function openGroupModal(groupId = null) {
    const existing = groupId ? state.data.groups.find((g) => g.id === groupId) : null;
    const isEdit = Boolean(existing);

    const defaults = existing || {
      name: '',
      courseId: 'ai',
      startDate: getTodayStr(),
      days: [1, 3, 5],
      startTime: '14:00',
      endTime: '16:00',
      teacher: 'Rasul',
      room: '',
    };

    openModal(`
      <div class="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
        <div>
          <h3 class="text-lg font-extrabold text-slate-900">${isEdit ? 'Guruhni tahrirlash' : 'Yangi guruh ochish'}</h3>
          <p class="text-xs text-slate-500 mt-0.5">Kurs, dars kunlari va vaqtini belgilang</p>
        </div>
        <button type="button" data-close-modal class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <form id="group-modal-form" class="p-6 space-y-4">
        <!-- Course Selection -->
        <div>
          <label class="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Kursni tanlang</label>
          <div class="grid grid-cols-2 gap-3">
            ${Object.values(COURSES).map((c) => `
              <label class="cursor-pointer">
                <input type="radio" name="courseId" value="${c.id}" ${defaults.courseId === c.id ? 'checked' : ''} class="peer sr-only" />
                <div class="rounded-xl border-2 border-slate-200 peer-checked:border-indigo-600 peer-checked:bg-indigo-50/50 p-3 transition">
                  <div class="flex items-center justify-between">
                    <span class="text-sm font-extrabold text-slate-900">${escapeHtml(c.name)}</span>
                    <span class="text-[11px] font-bold px-2 py-0.5 rounded-full ${c.badgeClass} border">${escapeHtml(c.durationLabel)}</span>
                  </div>
                  <div class="text-[11px] text-slate-500 mt-1">${escapeHtml(c.fullName)}</div>
                </div>
              </label>
            `).join('')}
          </div>
        </div>

        <!-- Group Name & Start Date -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label for="gm-name" class="block text-xs font-bold text-slate-700 mb-1">Guruh nomi *</label>
            <input
              id="gm-name"
              name="name"
              type="text"
              required
              value="${escapeHtml(defaults.name)}"
              placeholder="Masalan: AI-02 yoki FS-05"
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>
          <div>
            <label for="gm-start-date" class="block text-xs font-bold text-slate-700 mb-1">Boshlanish sanasi *</label>
            <input
              id="gm-start-date"
              name="startDate"
              type="date"
              required
              value="${escapeHtml(defaults.startDate)}"
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-sm font-mono-num focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>
        </div>

        <!-- Weekdays -->
        <div>
          <div class="flex items-center justify-between mb-1.5">
            <label class="block text-xs font-bold text-slate-700">Dars kunlari *</label>
            <div class="flex items-center gap-1.5">
              <button type="button" data-preset="1,3,5" class="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 transition">Du/Ch/Ju</button>
              <button type="button" data-preset="2,4,6" class="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 transition">Se/Pa/Sh</button>
            </div>
          </div>
          <div class="grid grid-cols-7 gap-1.5">
            ${WEEKDAYS.map((w) => {
              const checked = (defaults.days || []).includes(w.day);
              return `
                <label class="cursor-pointer">
                  <input type="checkbox" name="days" value="${w.day}" ${checked ? 'checked' : ''} class="peer sr-only" />
                  <div class="py-2 rounded-xl border border-slate-200 bg-slate-50 text-center text-xs font-bold text-slate-600 peer-checked:bg-indigo-600 peer-checked:text-white peer-checked:border-indigo-600 transition select-none">
                    ${w.short}
                  </div>
                </label>
              `;
            }).join('')}
          </div>
          <p id="gm-days-error" class="hidden text-xs text-rose-600 font-medium mt-1">Kamida bitta dars kunini tanlang.</p>
        </div>

        <!-- Time -->
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label for="gm-start-time" class="block text-xs font-bold text-slate-700 mb-1">Boshlanish soati *</label>
            <input
              id="gm-start-time"
              name="startTime"
              type="time"
              required
              value="${escapeHtml(defaults.startTime)}"
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-sm font-mono-num focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>
          <div>
            <label for="gm-end-time" class="block text-xs font-bold text-slate-700 mb-1">Tugash soati</label>
            <input
              id="gm-end-time"
              name="endTime"
              type="time"
              value="${escapeHtml(defaults.endTime || '')}"
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-sm font-mono-num focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>
        </div>

        <!-- Teacher & Room (Optional) -->
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label for="gm-teacher" class="block text-xs font-bold text-slate-700 mb-1">O'qituvchi (ixtiyoriy)</label>
            <input
              id="gm-teacher"
              name="teacher"
              type="text"
              value="${escapeHtml(defaults.teacher || '')}"
              placeholder="Masalan: Rasul"
              class="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>
          <div>
            <label for="gm-room" class="block text-xs font-bold text-slate-700 mb-1">Xona (ixtiyoriy)</label>
            <input
              id="gm-room"
              name="room"
              type="text"
              value="${escapeHtml(defaults.room || '')}"
              placeholder="Masalan: 2-xona"
              class="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>
        </div>

        <!-- Live Schedule Preview -->
        <div id="gm-preview" class="rounded-xl bg-indigo-50/70 border border-indigo-100 px-3.5 py-2.5 text-xs text-indigo-800 font-medium"></div>

        <div class="pt-2 flex items-center justify-end gap-2.5">
          <button type="button" data-close-modal class="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition">
            Bekor qilish
          </button>
          <button type="submit" class="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm transition">
            ${isEdit ? 'Saqlash' : 'Guruhni yaratish'}
          </button>
        </div>
      </form>
    `);

    const modalRoot = document.getElementById('modal-root');
    modalRoot.querySelectorAll('[data-close-modal]').forEach((btn) => btn.addEventListener('click', closeModal));

    const form = document.getElementById('group-modal-form');
    const previewEl = document.getElementById('gm-preview');
    const daysErrorEl = document.getElementById('gm-days-error');

    function updatePreview() {
      const startDate = form.elements.startDate.value || getTodayStr();
      const selectedDays = Array.from(form.querySelectorAll('input[name="days"]:checked')).map((el) => Number(el.value));
      if (selectedDays.length === 0) {
        previewEl.textContent = '1 oylik jadval yaratish uchun kamida bitta dars kunini tanlang.';
        return;
      }
      const { periodStartStr, periodEndStr, lessons } = getMonthLessons({ startDate, days: selectedDays }, 0);
      previewEl.innerHTML = `1-oy (<strong>${formatDisplayDate(periodStartStr)}</strong> — <strong>${formatDisplayDate(periodEndStr)}</strong>) davomida <strong>${lessons.length} ta</strong> dars kuni avtomatik shakllanadi.`;
    }

    updatePreview();
    form.addEventListener('change', () => {
      daysErrorEl.classList.add('hidden');
      updatePreview();
    });

    form.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const presetDays = btn.dataset.preset.split(',').map(Number);
        form.querySelectorAll('input[name="days"]').forEach((cb) => {
          cb.checked = presetDays.includes(Number(cb.value));
        });
        daysErrorEl.classList.add('hidden');
        updatePreview();
      });
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = form.elements.name.value.trim();
      const courseId = form.elements.courseId.value;
      const startDate = form.elements.startDate.value;
      const startTime = form.elements.startTime.value;
      const endTime = form.elements.endTime.value;
      const teacher = form.elements.teacher.value.trim();
      const room = form.elements.room.value.trim();
      const days = Array.from(form.querySelectorAll('input[name="days"]:checked')).map((el) => Number(el.value));

      if (!name) return;
      if (days.length === 0) {
        daysErrorEl.classList.remove('hidden');
        return;
      }

      if (isEdit) {
        existing.name = name;
        existing.courseId = courseId;
        existing.startDate = startDate;
        existing.days = days;
        existing.startTime = startTime;
        existing.endTime = endTime;
        existing.teacher = teacher;
        existing.room = room;
        saveData();
        closeModal();
        renderApp();
        showToast(`"${name}" guruhi yangilandi`);
      } else {
        const newGroup = {
          id: uid('grp'),
          name,
          courseId,
          startDate,
          days,
          startTime,
          endTime,
          teacher,
          room,
          createdAt: new Date().toISOString(),
          students: [],
          attendance: {},
        };
        state.data.groups.unshift(newGroup);
        state.activeGroupId = newGroup.id;
        state.activeMonthIndex = 0;
        state.quickDateStr = null;
        saveData();
        closeModal();
        renderApp();
        showToast(`"${name}" guruhi ochildi! Endi o'quvchi qo'shishingiz mumkin.`);
      }
    });

    document.getElementById('gm-name').focus();
  }

  function openEditStudentModal(groupId, studentId) {
    const group = state.data.groups.find((g) => g.id === groupId);
    const student = group?.students.find((s) => s.id === studentId);
    if (!group || !student) return;

    openModal(`
      <div class="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
        <h3 class="text-lg font-extrabold text-slate-900">O'quvchini tahrirlash</h3>
        <button type="button" data-close-modal class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
      <form id="edit-student-form" class="p-6 space-y-4">
        <div>
          <label for="es-name" class="block text-xs font-bold text-slate-700 mb-1">Ism-familiya *</label>
          <input id="es-name" type="text" required value="${escapeHtml(student.fullName)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500" />
        </div>
        <div>
          <label for="es-phone" class="block text-xs font-bold text-slate-700 mb-1">Telefon raqami</label>
          <input id="es-phone" type="tel" value="${escapeHtml(student.phone || '')}" placeholder="+998 90 123 45 67" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500" />
        </div>
        <div class="pt-2 flex items-center justify-end gap-2.5">
          <button type="button" data-close-modal class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">Bekor qilish</button>
          <button type="submit" class="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold">Saqlash</button>
        </div>
      </form>
    `);

    document.getElementById('modal-root').querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', closeModal));
    document.getElementById('edit-student-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const fullName = document.getElementById('es-name').value.trim();
      const phone = document.getElementById('es-phone').value.trim();
      if (!fullName) return;
      student.fullName = fullName;
      student.phone = phone;
      saveData();
      closeModal();
      renderApp();
      showToast('O\'quvchi ma\'lumotlari yangilandi');
    });
  }

  function openConfirmDeleteModal({ title, message, onConfirm }) {
    openModal(`
      <div class="p-6">
        <div class="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mb-4">
          <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
          </svg>
        </div>
        <h3 class="text-lg font-extrabold text-slate-900">${escapeHtml(title)}</h3>
        <p class="text-sm text-slate-600 mt-1.5">${escapeHtml(message)}</p>
        <div class="mt-6 flex items-center justify-end gap-2.5">
          <button type="button" data-close-modal class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition">Bekor qilish</button>
          <button type="button" id="confirm-delete-btn" class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition">Ha, o'chirilsin</button>
        </div>
      </div>
    `);
    document.getElementById('modal-root').querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', closeModal));
    document.getElementById('confirm-delete-btn').addEventListener('click', () => {
      onConfirm();
      closeModal();
    });
  }

  function openBackupModal() {
    openModal(`
      <div class="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
        <div>
          <h3 class="text-lg font-extrabold text-slate-900">Ma'lumotlar zaxirasi</h3>
          <p class="text-xs text-slate-500 mt-0.5">Barcha guruhlar va davomat tarixini saqlang yoki tiklang</p>
        </div>
        <button type="button" data-close-modal class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
      <div class="p-6 space-y-4">
        <div class="rounded-xl border border-slate-200 p-4 flex items-center justify-between gap-3">
          <div>
            <div class="text-sm font-bold text-slate-900">JSON nusxasini yuklab olish</div>
            <div class="text-xs text-slate-500 mt-0.5">Kompyuterga zaxira fayl sifatida saqlaydi</div>
          </div>
          <button type="button" id="backup-export-btn" class="shrink-0 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition">Yuklab olish</button>
        </div>

        <div class="rounded-xl border border-slate-200 p-4 flex items-center justify-between gap-3">
          <div>
            <div class="text-sm font-bold text-slate-900">JSON fayldan tiklash</div>
            <div class="text-xs text-slate-500 mt-0.5">Avval saqlangan zaxira faylni yuklang</div>
          </div>
          <label class="shrink-0 cursor-pointer px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition">
            Fayl tanlash
            <input type="file" id="backup-import-input" accept=".json,application/json" class="hidden" />
          </label>
        </div>
      </div>
    `);

    document.getElementById('modal-root').querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', closeModal));

    document.getElementById('backup-export-btn').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `whydots-backup-${getTodayStr()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Zaxira fayl yuklab olindi');
    });

    document.getElementById('backup-import-input').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (!parsed || !Array.isArray(parsed.groups)) {
            showToast('Noto\'g\'ri zaxira fayl formati', 'error');
            return;
          }
          state.data = parsed;
          state.activeGroupId = null;
          saveData();
          closeModal();
          renderApp();
          showToast('Ma\'lumotlar muvaffaqiyatli tiklandi');
        } catch {
          showToast('Faylni o\'qishda xatolik yuz berdi', 'error');
        }
      };
      reader.readAsText(file);
    });
  }

  // ==========================================
  // 11. CSV EXPORT
  // ==========================================
  function exportGroupMonthCsv(groupId) {
    const group = state.data.groups.find((g) => g.id === groupId);
    if (!group) return;
    const { lessons } = getMonthLessons(group, state.activeMonthIndex);
    const students = group.students || [];

    const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;

    const header = [
      '#',
      "O'quvchi",
      'Telefon',
      ...lessons.map((l) => `${formatDisplayDate(l.dateStr)} (${l.weekdayShort} ${l.startTime})`),
      'Keldi',
      'Jami belgilangan',
      'Foiz',
    ];

    const rows = students.map((stu, idx) => {
      const stuStats = getStudentMonthStats(group, stu.id, lessons);
      const marks = lessons.map((l) => {
        const st = group.attendance?.[l.dateStr]?.[stu.id];
        return st === 'present' ? 'Bor' : st === 'absent' ? "Yo'q" : '-';
      });
      return [
        idx + 1,
        stu.fullName,
        stu.phone || '',
        ...marks,
        stuStats.present,
        stuStats.marked,
        stuStats.rate !== null ? `${stuStats.rate}%` : '-',
      ];
    });

    const csvContent = '\uFEFF' + [header, ...rows].map((r) => r.map(escapeCsv).join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `whydots-${group.name}-${state.activeMonthIndex + 1}-oy.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('CSV jadval yuklab olindi');
  }

  // ==========================================
  // 12. EVENT BINDING
  // ==========================================
  function bindAppEvents(activeGroup) {
    const appRoot = document.getElementById('app-root');

    // Click delegation
    appRoot.onclick = (e) => {
      const target = e.target.closest('[data-action]');
      if (!target) return;
      const action = target.dataset.action;

      switch (action) {
        case 'go-home':
          state.activeGroupId = null;
          state.studentSearch = '';
          state.quickDateStr = null;
          renderApp();
          break;

        case 'logout':
          logout();
          break;

        case 'open-create-group':
          openGroupModal(null);
          break;

        case 'open-edit-group':
          openGroupModal(target.dataset.groupId);
          break;

        case 'open-group':
          state.activeGroupId = target.dataset.groupId;
          state.activeMonthIndex = 0;
          state.studentSearch = '';
          state.quickDateStr = null;
          renderApp();
          break;

        case 'confirm-delete-group': {
          const grp = state.data.groups.find((g) => g.id === target.dataset.groupId);
          if (!grp) break;
          openConfirmDeleteModal({
            title: `"${grp.name}" guruhini o'chirish`,
            message: "Guruhdagi barcha o'quvchilar va davomat ma'lumotlari o'chiriladi. Davom etasizmi?",
            onConfirm: () => {
              state.data.groups = state.data.groups.filter((g) => g.id !== grp.id);
              if (state.activeGroupId === grp.id) state.activeGroupId = null;
              saveData();
              renderApp();
              showToast(`"${grp.name}" guruhi o'chirildi`, 'info');
            },
          });
          break;
        }

        case 'filter-course':
          state.courseFilter = target.dataset.course;
          renderApp();
          break;

        case 'reset-filters':
          state.courseFilter = 'all';
          state.groupSearch = '';
          renderApp();
          break;

        case 'select-month':
          state.activeMonthIndex = Number(target.dataset.monthIndex) || 0;
          state.quickDateStr = null;
          renderApp();
          break;

        case 'cycle-attendance':
          cycleAttendanceStatus(target.dataset.groupId, target.dataset.date, target.dataset.studentId);
          break;

        case 'set-attendance':
          setAttendanceStatus(
            target.dataset.groupId,
            target.dataset.date,
            target.dataset.studentId,
            target.dataset.status || null
          );
          break;

        case 'mark-all-present':
          markAllForDate(target.dataset.groupId, target.dataset.date, 'present');
          break;

        case 'clear-all-date':
          markAllForDate(target.dataset.groupId, target.dataset.date, null);
          break;

        case 'open-edit-student':
          openEditStudentModal(target.dataset.groupId, target.dataset.studentId);
          break;

        case 'confirm-delete-student': {
          const grp = state.data.groups.find((g) => g.id === target.dataset.groupId);
          const stu = grp?.students.find((s) => s.id === target.dataset.studentId);
          if (!grp || !stu) break;
          openConfirmDeleteModal({
            title: "O'quvchini o'chirish",
            message: `"${stu.fullName}" guruhdan o'chiriladi. Davom etasizmi?`,
            onConfirm: () => {
              grp.students = grp.students.filter((s) => s.id !== stu.id);
              if (grp.attendance) {
                Object.keys(grp.attendance).forEach((dateKey) => {
                  delete grp.attendance[dateKey][stu.id];
                });
              }
              saveData();
              renderApp();
              showToast(`"${stu.fullName}" o'chirildi`, 'info');
            },
          });
          break;
        }

        case 'export-csv':
          exportGroupMonthCsv(target.dataset.groupId);
          break;

        case 'open-backup-modal':
          openBackupModal();
          break;
      }
    };

    // Group search input
    const groupSearchInput = document.getElementById('group-search-input');
    if (groupSearchInput) {
      groupSearchInput.addEventListener('input', (e) => {
        const pos = e.target.selectionStart;
        state.groupSearch = e.target.value;
        renderApp();
        const fresh = document.getElementById('group-search-input');
        if (fresh) {
          fresh.focus();
          fresh.setSelectionRange(pos, pos);
        }
      });
    }

    // Student search input
    const studentSearchInput = document.getElementById('student-search-input');
    if (studentSearchInput) {
      studentSearchInput.addEventListener('input', (e) => {
        const pos = e.target.selectionStart;
        state.studentSearch = e.target.value;
        renderApp();
        const fresh = document.getElementById('student-search-input');
        if (fresh) {
          fresh.focus();
          fresh.setSelectionRange(pos, pos);
        }
      });
    }

    // Quick daily date selector
    const quickDateSelect = document.getElementById('quick-date-select');
    if (quickDateSelect) {
      quickDateSelect.addEventListener('change', (e) => {
        state.quickDateStr = e.target.value;
        renderApp();
      });
    }

    // Add student form
    const addStudentForm = document.getElementById('add-student-form');
    if (addStudentForm && activeGroup) {
      addStudentForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const nameInput = document.getElementById('new-student-name');
        const phoneInput = document.getElementById('new-student-phone');
        const fullName = nameInput.value.trim();
        const phone = phoneInput.value.trim();
        if (!fullName) return;

        activeGroup.students.push({
          id: uid('stu'),
          fullName,
          phone,
          note: '',
          createdAt: new Date().toISOString(),
        });
        saveData();
        renderApp();
        showToast(`${fullName} guruhga qo'shildi`);
        const freshInput = document.getElementById('new-student-name');
        if (freshInput) freshInput.focus();
      });
    }
  }

  // ==========================================
  // 13. BOOTSTRAP
  // ==========================================
  function init() {
    const yearEl = document.getElementById('login-year');
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());

    // Password toggle on login form
    const toggleBtn = document.getElementById('toggle-password-btn');
    const passwordInput = document.getElementById('login-password');
    const eyeOpen = document.getElementById('eye-open-icon');
    const eyeClosed = document.getElementById('eye-closed-icon');

    if (toggleBtn && passwordInput) {
      toggleBtn.addEventListener('click', () => {
        const isPwd = passwordInput.type === 'password';
        passwordInput.type = isPwd ? 'text' : 'password';
        eyeOpen.classList.toggle('hidden', isPwd);
        eyeClosed.classList.toggle('hidden', !isPwd);
      });
    }

    // Login submit
    const loginForm = document.getElementById('login-form');
    const loginCard = document.getElementById('login-card');
    const loginError = document.getElementById('login-error');

    if (loginForm) {
      loginForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const username = document.getElementById('login-username').value;
        const password = passwordInput.value;
        const remember = document.getElementById('remember-me').checked;

        if (!login(username, password, remember)) {
          loginError.classList.remove('hidden');
          loginCard.classList.remove('animate-shake');
          // Trigger reflow to replay shake animation
          void loginCard.offsetWidth;
          loginCard.classList.add('animate-shake');
          passwordInput.select();
        }
      });
    }

    // Close modal with Escape key
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeModal();
    });

    // Check session
    if (checkExistingSession()) {
      state.isAuthenticated = true;
      loadData();
      mountAuthenticatedApp();
    } else {
      document.getElementById('login-username')?.focus();
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
