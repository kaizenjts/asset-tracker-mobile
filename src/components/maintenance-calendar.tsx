import React, { useMemo } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PaperTheme } from '@/constants/theme';
import {
  CalendarEventItem,
  CalendarMonthSummary,
  formatIntervalLabel,
} from '@/services/logBookService';

export type CalendarScale = 'month' | 'year';

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const WEEKDAY_SHORT_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const WEEKDAY_FULL_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export interface MaintenanceCalendarProps {
  year: number;
  month: number; // 1 - 12
  scale: CalendarScale;
  selectedDate: string; // YYYY-MM-DD
  events: CalendarEventItem[];
  yearMonths: CalendarMonthSummary[];
  nearestPrevDate?: string | null;
  nearestNextDate?: string | null;
  isLoading: boolean;
  isGlobalMode: boolean;
  onChangeScale: (scale: CalendarScale) => void;
  onSelectDate: (isoDate: string) => void;
  onChangeMonth: (year: number, month: number, focusDate?: string) => void;
  onChangeYear: (year: number) => void;
  onJumpToDate: (isoDate: string) => void;
  onPressLogEvent: (event: CalendarEventItem) => void;
  onPressCompletePm: (event: CalendarEventItem) => void;
}

const getTodayIsoLocal = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const formatSelectedDateHeader = (isoDate: string): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const dateObj = new Date(y, m - 1, d);
  const weekday = WEEKDAY_FULL_ID[dateObj.getDay()] || '';
  const monthName = MONTH_NAMES_ID[m - 1] || '';
  return `${weekday}, ${d} ${monthName} ${y}`;
};

const formatShortDateId = (isoDate: string): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  return `${d} ${MONTH_SHORT_ID[m - 1] || ''} ${y}`;
};

const getCategoryBadge = (event: CalendarEventItem) => {
  if ((event.status || '').toUpperCase() === 'ON_HOLD') {
    return { bg: PaperTheme.warningLight, text: PaperTheme.warning, label: 'ON HOLD' };
  }
  if (event.category === 'OVERDUE_PM') {
    return { bg: PaperTheme.dangerLight, text: PaperTheme.danger, label: 'TERLAMBAT' };
  }
  if (event.category === 'OPEN_CM') {
    return { bg: PaperTheme.dangerLight, text: PaperTheme.danger, label: event.status === 'IN_PROGRESS' ? 'CM PROSES' : 'CM AKTIF' };
  }
  if (event.category === 'UPCOMING_PM') {
    return event.isProjected
      ? { bg: PaperTheme.infoLight, text: PaperTheme.info, label: 'PROYEKSI PM' }
      : { bg: PaperTheme.warningLight, text: PaperTheme.warning, label: 'JADWAL PM' };
  }
  if (event.maintenanceType === 'CORRECTIVE') {
    return { bg: PaperTheme.accentLight, text: PaperTheme.accentColor, label: 'RIWAYAT CM' };
  }
  return { bg: PaperTheme.successLight, text: PaperTheme.success, label: 'RIWAYAT PM' };
};

export function MaintenanceCalendar({
  year,
  month,
  scale,
  selectedDate,
  events,
  yearMonths,
  nearestPrevDate,
  nearestNextDate,
  isLoading,
  isGlobalMode,
  onChangeScale,
  onSelectDate,
  onChangeMonth,
  onChangeYear,
  onJumpToDate,
  onPressLogEvent,
  onPressCompletePm,
}: MaintenanceCalendarProps) {
  const todayIso = useMemo(() => getTodayIsoLocal(), []);
  const currentRealYear = useMemo(() => new Date().getFullYear(), []);
  const currentRealMonth = useMemo(() => new Date().getMonth() + 1, []);

  const eventsByDate = useMemo(() => {
    const map: Record<string, CalendarEventItem[]> = {};
    for (const ev of events) {
      if (!ev.date) continue;
      if (!map[ev.date]) {
        map[ev.date] = [];
      }
      map[ev.date].push(ev);
    }
    return map;
  }, [events]);

  const monthSummary = useMemo(() => {
    let historyPm = 0;
    let historyCm = 0;
    let upcoming = 0;
    let urgent = 0;
    for (const ev of events) {
      if (ev.category === 'HISTORY') {
        if (ev.maintenanceType === 'CORRECTIVE') historyCm += 1;
        else historyPm += 1;
      } else if (ev.category === 'UPCOMING_PM') {
        upcoming += 1;
      } else {
        urgent += 1;
      }
    }
    return { historyPm, historyCm, upcoming, urgent };
  }, [events]);

  const yearSummary = useMemo(() => {
    let historyPm = 0;
    let historyCm = 0;
    let upcoming = 0;
    let urgent = 0;
    let total = 0;
    for (const m of yearMonths) {
      historyPm += m.historyPm;
      historyCm += m.historyCm;
      upcoming += m.upcomingPm;
      urgent += m.urgent;
      total += m.total;
    }
    return { historyPm, historyCm, upcoming, urgent, total };
  }, [yearMonths]);

  const activeSummary = scale === 'year' ? yearSummary : monthSummary;

  const calendarCells = useMemo(() => {
    const firstDayWeekday = new Date(year, month - 1, 1).getDay(); // 0 = Sun
    const daysInMonth = new Date(year, month, 0).getDate();
    const cells: Array<{ key: string; day: number | null; isoDate: string }> = [];

    for (let i = 0; i < firstDayWeekday; i += 1) {
      cells.push({ key: `empty-start-${i}`, day: null, isoDate: '' });
    }

    const mm = String(month).padStart(2, '0');
    for (let d = 1; d <= daysInMonth; d += 1) {
      const dd = String(d).padStart(2, '0');
      const isoDate = `${year}-${mm}-${dd}`;
      cells.push({ key: isoDate, day: d, isoDate });
    }

    while (cells.length % 7 !== 0) {
      cells.push({ key: `empty-end-${cells.length}`, day: null, isoDate: '' });
    }

    return cells;
  }, [year, month]);

  const selectedDayEvents = useMemo(
    () => eventsByDate[selectedDate] ?? [],
    [eventsByDate, selectedDate],
  );

  const firstEventDateInMonth = useMemo(() => {
    const dates = Object.keys(eventsByDate).sort();
    return dates.length > 0 ? dates[0] : null;
  }, [eventsByDate]);

  const handlePrevPeriod = () => {
    if (scale === 'year') {
      onChangeYear(year - 1);
      return;
    }
    if (month === 1) {
      onChangeMonth(year - 1, 12);
    } else {
      onChangeMonth(year, month - 1);
    }
  };

  const handleNextPeriod = () => {
    if (scale === 'year') {
      onChangeYear(year + 1);
      return;
    }
    if (month === 12) {
      onChangeMonth(year + 1, 1);
    } else {
      onChangeMonth(year, month + 1);
    }
  };

  const handleJumpToday = () => {
    const now = new Date();
    const today = getTodayIsoLocal();
    if (scale === 'year') {
      onChangeYear(now.getFullYear());
    } else {
      onChangeMonth(now.getFullYear(), now.getMonth() + 1, today);
    }
  };

  const handleSelectMonthTile = (item: CalendarMonthSummary) => {
    onChangeScale('month');
    onChangeMonth(year, item.month, item.firstEventDate || undefined);
  };

  const getDotsForDate = (isoDate: string): string[] => {
    const dayEvents = eventsByDate[isoDate];
    if (!dayEvents || dayEvents.length === 0) return [];
    const dots: string[] = [];

    const hasUrgent = dayEvents.some(
      (e) => e.category === 'OVERDUE_PM' || e.category === 'OPEN_CM',
    );
    const hasUpcoming = dayEvents.some((e) => e.category === 'UPCOMING_PM');
    const hasHistoryCm = dayEvents.some(
      (e) => e.category === 'HISTORY' && e.maintenanceType === 'CORRECTIVE',
    );
    const hasHistoryPm = dayEvents.some(
      (e) => e.category === 'HISTORY' && e.maintenanceType !== 'CORRECTIVE',
    );

    if (hasUrgent) dots.push(PaperTheme.danger);
    if (hasUpcoming) dots.push(PaperTheme.info);
    if (hasHistoryCm) dots.push(PaperTheme.accentColor);
    if (hasHistoryPm) dots.push(PaperTheme.success);
    return dots;
  };

  const isCurrentMonthToday =
    todayIso.startsWith(`${year}-${String(month).padStart(2, '0')}-`);
  const isCurrentYearToday = year === currentRealYear;

  return (
    <View style={styles.wrapper}>
      {/* Calendar Card */}
      <View style={styles.calendarCard}>
        {/* iOS-style Scale Segmented Control: Bulan | Tahun */}
        <View style={styles.scaleSegmentTrack} accessibilityRole="tablist">
          <TouchableOpacity
            style={[
              styles.scaleSegmentBtn,
              scale === 'month' && styles.scaleSegmentBtnActive,
            ]}
            onPress={() => onChangeScale('month')}
            activeOpacity={0.8}
            accessibilityRole="tab"
            accessibilityState={{ selected: scale === 'month' }}
          >
            <Text
              style={[
                styles.scaleSegmentText,
                scale === 'month' && styles.scaleSegmentTextActive,
              ]}
            >
              Bulan
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.scaleSegmentBtn,
              scale === 'year' && styles.scaleSegmentBtnActive,
            ]}
            onPress={() => onChangeScale('year')}
            activeOpacity={0.8}
            accessibilityRole="tab"
            accessibilityState={{ selected: scale === 'year' }}
          >
            <Text
              style={[
                styles.scaleSegmentText,
                scale === 'year' && styles.scaleSegmentTextActive,
              ]}
            >
              Tahun
            </Text>
          </TouchableOpacity>
        </View>

        {/* Period Navigation Header */}
        <View style={styles.monthHeader}>
          <TouchableOpacity
            style={styles.navBtn}
            onPress={handlePrevPeriod}
            activeOpacity={0.7}
            accessibilityLabel={scale === 'year' ? 'Tahun sebelumnya' : 'Bulan sebelumnya'}
          >
            <Ionicons name="chevron-back" size={20} color={PaperTheme.textPrimary} />
          </TouchableOpacity>

          <View style={styles.monthTitleWrap}>
            {scale === 'month' ? (
              <TouchableOpacity
                style={styles.monthTitleBtn}
                onPress={() => onChangeScale('year')}
                activeOpacity={0.7}
                accessibilityLabel="Buka tampilan tahunan"
              >
                <Text style={styles.monthTitle}>
                  {MONTH_NAMES_ID[month - 1]} {year}
                </Text>
                <Ionicons name="chevron-down" size={14} color={PaperTheme.textSecondary} />
              </TouchableOpacity>
            ) : (
              <Text style={styles.monthTitle}>{year}</Text>
            )}
            {(scale === 'month' ? !isCurrentMonthToday : !isCurrentYearToday) && (
              <TouchableOpacity
                style={styles.todayChip}
                onPress={handleJumpToday}
                activeOpacity={0.75}
              >
                <Text style={styles.todayChipText}>
                  {scale === 'year' ? 'Tahun Ini' : 'Hari Ini'}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity
            style={styles.navBtn}
            onPress={handleNextPeriod}
            activeOpacity={0.7}
            accessibilityLabel={scale === 'year' ? 'Tahun berikutnya' : 'Bulan berikutnya'}
          >
            <Ionicons name="chevron-forward" size={20} color={PaperTheme.textPrimary} />
          </TouchableOpacity>
        </View>

        {/* Period Summary Strip */}
        <View style={styles.summaryRow}>
          <View style={[styles.summaryPill, { backgroundColor: PaperTheme.successLight }]}>
            <View style={[styles.legendDot, { backgroundColor: PaperTheme.success }]} />
            <Text style={[styles.summaryText, { color: PaperTheme.success }]}>
              Riwayat PM: {activeSummary.historyPm}
            </Text>
          </View>
          <View style={[styles.summaryPill, { backgroundColor: PaperTheme.accentLight }]}>
            <View style={[styles.legendDot, { backgroundColor: PaperTheme.accentColor }]} />
            <Text style={[styles.summaryText, { color: PaperTheme.accentColor }]}>
              Riwayat CM: {activeSummary.historyCm}
            </Text>
          </View>
          <View style={[styles.summaryPill, { backgroundColor: PaperTheme.infoLight }]}>
            <View style={[styles.legendDot, { backgroundColor: PaperTheme.info }]} />
            <Text style={[styles.summaryText, { color: PaperTheme.info }]}>
              Jadwal PM: {activeSummary.upcoming}
            </Text>
          </View>
          <View style={[styles.summaryPill, { backgroundColor: PaperTheme.dangerLight }]}>
            <View style={[styles.legendDot, { backgroundColor: PaperTheme.danger }]} />
            <Text style={[styles.summaryText, { color: PaperTheme.danger }]}>
              Mendesak: {activeSummary.urgent}
            </Text>
          </View>
        </View>

        {scale === 'year' ? (
          isLoading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="small" color={PaperTheme.accentColor} />
              <Text style={styles.loadingText}>Memuat ringkasan tahun {year}...</Text>
            </View>
          ) : (
            <View style={styles.yearGrid}>
              {yearMonths.map((item) => {
                const isThisMonth =
                  year === currentRealYear && item.month === currentRealMonth;
                const isSelectedMonth = item.month === month;
                const hasEvents = item.total > 0;
                const tileDots: string[] = [];
                if (item.urgent > 0) tileDots.push(PaperTheme.danger);
                if (item.upcomingPm > 0) tileDots.push(PaperTheme.info);
                if (item.historyCm > 0) tileDots.push(PaperTheme.accentColor);
                if (item.historyPm > 0) tileDots.push(PaperTheme.success);

                return (
                  <TouchableOpacity
                    key={`year-month-${item.month}`}
                    style={[
                      styles.yearMonthTile,
                      hasEvents && styles.yearMonthTileActive,
                      isSelectedMonth && styles.yearMonthTileSelected,
                      isThisMonth && styles.yearMonthTileToday,
                    ]}
                    onPress={() => handleSelectMonthTile(item)}
                    activeOpacity={0.75}
                    accessibilityLabel={`${MONTH_NAMES_ID[item.month - 1]} ${year}, ${item.total} kegiatan`}
                  >
                    <Text
                      style={[
                        styles.yearMonthName,
                        !hasEvents && styles.yearMonthNameMuted,
                        isThisMonth && styles.yearMonthNameToday,
                      ]}
                    >
                      {MONTH_SHORT_ID[item.month - 1]}
                    </Text>

                    {hasEvents ? (
                      <>
                        <View style={styles.yearDotsRow}>
                          {tileDots.map((dotColor, idx) => (
                            <View
                              key={`ydot-${item.month}-${idx}`}
                              style={[styles.yearEventDot, { backgroundColor: dotColor }]}
                            />
                          ))}
                        </View>
                        <Text style={styles.yearMonthCount}>{item.total} jadwal</Text>
                      </>
                    ) : (
                      <Text style={styles.yearMonthEmpty}>—</Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          )
        ) : (
          <>
            {/* Weekday Header */}
            <View style={styles.weekdayRow}>
              {WEEKDAY_SHORT_ID.map((dayLabel, idx) => (
                <View key={dayLabel} style={styles.weekdayCell}>
                  <Text
                    style={[
                      styles.weekdayText,
                      idx === 0 && { color: PaperTheme.danger },
                    ]}
                  >
                    {dayLabel}
                  </Text>
                </View>
              ))}
            </View>

            {/* Calendar Grid */}
            {isLoading ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator size="small" color={PaperTheme.accentColor} />
                <Text style={styles.loadingText}>Memuat kalender bulan ini...</Text>
              </View>
            ) : (
              <View style={styles.grid}>
                {calendarCells.map((cell) => {
                  if (cell.day === null) {
                    return <View key={cell.key} style={styles.dayCell} />;
                  }

                  const isSelected = cell.isoDate === selectedDate;
                  const isToday = cell.isoDate === todayIso;
                  const dots = getDotsForDate(cell.isoDate);

                  return (
                    <TouchableOpacity
                      key={cell.key}
                      style={styles.dayCell}
                      onPress={() => onSelectDate(cell.isoDate)}
                      activeOpacity={0.7}
                    >
                      <View
                        style={[
                          styles.dayCircle,
                          isToday && !isSelected && styles.dayCircleToday,
                          isSelected && styles.dayCircleSelected,
                        ]}
                      >
                        <Text
                          style={[
                            styles.dayNumber,
                            isToday && !isSelected && styles.dayNumberToday,
                            isSelected && styles.dayNumberSelected,
                          ]}
                        >
                          {cell.day}
                        </Text>
                      </View>
                      <View style={styles.dotsRow}>
                        {dots.map((color, dotIdx) => (
                          <View
                            key={`${cell.key}-dot-${dotIdx}`}
                            style={[
                              styles.eventDot,
                              { backgroundColor: color },
                            ]}
                          />
                        ))}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </>
        )}
      </View>

      {/* Year View Empty-Year Quick Jump Banner */}
      {scale === 'year' && !isLoading && yearSummary.total === 0 ? (
        <View style={styles.emptyAgendaCard}>
          <Ionicons name="calendar-outline" size={28} color={PaperTheme.textMuted} />
          <Text style={styles.emptyAgendaTitle}>Tidak ada jadwal di tahun {year}</Text>
          <Text style={styles.emptyAgendaSub}>
            Asset dengan siklus 1–2 tahunan mungkin terjadwal di tahun sebelumnya atau berikutnya.
          </Text>
          <View style={styles.quickJumpRow}>
            {nearestPrevDate ? (
              <TouchableOpacity
                style={styles.jumpNearestBtn}
                onPress={() => onJumpToDate(nearestPrevDate)}
                activeOpacity={0.8}
              >
                <Ionicons name="arrow-back-circle-outline" size={15} color={PaperTheme.accentColor} />
                <Text style={styles.jumpNearestText}>
                  Sebelumnya: {formatShortDateId(nearestPrevDate)}
                </Text>
              </TouchableOpacity>
            ) : null}
            {nearestNextDate ? (
              <TouchableOpacity
                style={styles.jumpNearestBtn}
                onPress={() => onJumpToDate(nearestNextDate)}
                activeOpacity={0.8}
              >
                <Ionicons name="arrow-forward-circle-outline" size={15} color={PaperTheme.accentColor} />
                <Text style={styles.jumpNearestText}>
                  Berikutnya: {formatShortDateId(nearestNextDate)}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      ) : null}

      {/* Selected Date Agenda (Month View only) */}
      {scale === 'month' ? (
      <View style={styles.agendaSection}>
        <View style={styles.agendaHeaderRow}>
          <Text style={styles.agendaHeader}>
            {formatSelectedDateHeader(selectedDate)}
          </Text>
          <Text style={styles.agendaCount}>
            {selectedDayEvents.length} kegiatan
          </Text>
        </View>

        {selectedDayEvents.length === 0 ? (
          <View style={styles.emptyAgendaCard}>
            <Ionicons name="calendar-outline" size={28} color={PaperTheme.textMuted} />
            <Text style={styles.emptyAgendaTitle}>
              {events.length === 0
                ? `Tidak ada jadwal di ${MONTH_NAMES_ID[month - 1]} ${year}`
                : 'Tidak ada jadwal di tanggal ini'}
            </Text>
            <Text style={styles.emptyAgendaSub}>
              {events.length === 0
                ? 'Lompat ke jadwal terdekat atau buka tampilan Tahun untuk melihat siklus jangka panjang.'
                : 'Pilih tanggal bertanda titik warna untuk melihat riwayat atau jadwal maintenance.'}
            </Text>
            {firstEventDateInMonth && firstEventDateInMonth !== selectedDate ? (
              <TouchableOpacity
                style={styles.jumpNearestBtn}
                onPress={() => onSelectDate(firstEventDateInMonth)}
                activeOpacity={0.8}
              >
                <Ionicons name="locate-outline" size={15} color={PaperTheme.accentColor} />
                <Text style={styles.jumpNearestText}>
                  Lihat tanggal terdekat ({firstEventDateInMonth.split('-').reverse().join('-')})
                </Text>
              </TouchableOpacity>
            ) : events.length === 0 && (nearestPrevDate || nearestNextDate) ? (
              <View style={styles.quickJumpRow}>
                {nearestPrevDate ? (
                  <TouchableOpacity
                    style={styles.jumpNearestBtn}
                    onPress={() => onJumpToDate(nearestPrevDate)}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="arrow-back-circle-outline" size={15} color={PaperTheme.accentColor} />
                    <Text style={styles.jumpNearestText}>
                      Sebelumnya: {formatShortDateId(nearestPrevDate)}
                    </Text>
                  </TouchableOpacity>
                ) : null}
                {nearestNextDate ? (
                  <TouchableOpacity
                    style={styles.jumpNearestBtn}
                    onPress={() => onJumpToDate(nearestNextDate)}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="arrow-forward-circle-outline" size={15} color={PaperTheme.accentColor} />
                    <Text style={styles.jumpNearestText}>
                      Berikutnya: {formatShortDateId(nearestNextDate)}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : (
          selectedDayEvents.map((ev) => {
            const badge = getCategoryBadge(ev);
            const isPmEvent = ev.category === 'UPCOMING_PM' || ev.category === 'OVERDUE_PM';
            const canCompleteNow = isPmEvent && !ev.isProjected;

            return (
              <TouchableOpacity
                key={ev.id}
                style={styles.eventCard}
                activeOpacity={isPmEvent ? 0.9 : 0.75}
                onPress={() => {
                  if (!isPmEvent && ev.rowId) {
                    onPressLogEvent(ev);
                  }
                }}
              >
                <View style={styles.eventTopRow}>
                  <View style={styles.eventBadgesLeft}>
                    <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                      <Text style={[styles.badgeText, { color: badge.text }]}>
                        {badge.label}
                      </Text>
                    </View>
                    {ev.noTransaksi ? (
                      <Text style={styles.trxText}>{ev.noTransaksi}</Text>
                    ) : ev.intervalValue && ev.intervalUnit ? (
                      <Text style={styles.intervalText}>
                        {formatIntervalLabel(ev.intervalValue, ev.intervalUnit)}
                      </Text>
                    ) : null}
                  </View>

                  {ev.priority ? (
                    <View style={[styles.badge, { backgroundColor: PaperTheme.warningLight }]}>
                      <Text style={[styles.badgeText, { color: PaperTheme.warning }]}>
                        {ev.priority}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <Text style={styles.eventTitle}>{ev.title}</Text>

                {isGlobalMode && ev.assetId ? (
                  <Text style={styles.eventAssetSub} numberOfLines={1}>
                    {ev.assetId}{ev.descs ? ` • ${ev.descs}` : ''}
                  </Text>
                ) : null}

                {ev.hasilPemeriksaan && ev.category === 'HISTORY' ? (
                  <Text style={styles.eventDesc} numberOfLines={2}>
                    Hasil: {ev.hasilPemeriksaan}
                  </Text>
                ) : ev.logMasalah && ev.category === 'OPEN_CM' ? (
                  <Text style={styles.eventDesc} numberOfLines={2}>
                    Masalah: {ev.logMasalah}
                  </Text>
                ) : ev.notes ? (
                  <Text style={styles.eventDesc} numberOfLines={2}>
                    Catatan: {ev.notes}
                  </Text>
                ) : null}

                <View style={styles.eventFooterRow}>
                  <View style={styles.picRow}>
                    <Ionicons name="person-outline" size={13} color={PaperTheme.textSecondary} />
                    <Text style={styles.picText}>PIC: {ev.pic || 'Umum'}</Text>
                  </View>

                  {canCompleteNow ? (
                    <TouchableOpacity
                      style={styles.completePmBtn}
                      onPress={() => onPressCompletePm(ev)}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="play-outline" size={15} color="#FFFFFF" />
                      <Text style={styles.completePmBtnText}>Mulai PM</Text>
                    </TouchableOpacity>
                  ) : ev.isProjected ? (
                    <Text style={styles.projectedHint}>Proyeksi otomatis</Text>
                  ) : (
                    <View style={styles.detailHintRow}>
                      <Text style={styles.detailHintText}>Detail</Text>
                      <Ionicons name="chevron-forward" size={14} color={PaperTheme.accentColor} />
                    </View>
                  )}
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 14,
  },
  calendarCard: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    padding: 12,
  },
  scaleSegmentTrack: {
    flexDirection: 'row',
    backgroundColor: PaperTheme.inputBg,
    borderRadius: 10,
    padding: 3,
    marginBottom: 10,
  },
  scaleSegmentBtn: {
    flex: 1,
    minHeight: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scaleSegmentBtnActive: {
    backgroundColor: PaperTheme.cardBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
  },
  scaleSegmentText: {
    fontSize: 13,
    fontWeight: '600',
    color: PaperTheme.textSecondary,
  },
  scaleSegmentTextActive: {
    color: PaperTheme.textPrimary,
    fontWeight: '700',
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  monthTitleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderRadius: 8,
  },
  yearGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  yearMonthTile: {
    width: '31.4%',
    minHeight: 74,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: PaperTheme.borderLight,
    backgroundColor: PaperTheme.pillBg,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  yearMonthTileActive: {
    backgroundColor: PaperTheme.cardBg,
    borderColor: PaperTheme.borderColor,
  },
  yearMonthTileSelected: {
    backgroundColor: PaperTheme.accentLight,
    borderColor: PaperTheme.accentBorder,
  },
  yearMonthTileToday: {
    borderColor: PaperTheme.accentColor,
    borderWidth: 1.5,
  },
  yearMonthName: {
    fontSize: 14,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  yearMonthNameMuted: {
    color: PaperTheme.textMuted,
    fontWeight: '600',
  },
  yearMonthNameToday: {
    color: PaperTheme.accentColor,
  },
  yearDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  yearEventDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  yearMonthCount: {
    fontSize: 11,
    fontWeight: '600',
    color: PaperTheme.textSecondary,
  },
  yearMonthEmpty: {
    fontSize: 13,
    color: PaperTheme.textMuted,
  },
  quickJumpRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 6,
  },
  navBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: PaperTheme.pillBg,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  monthTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  todayChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: PaperTheme.accentLight,
  },
  todayChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: PaperTheme.accentColor,
  },
  summaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  summaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  legendDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  summaryText: {
    fontSize: 11,
    fontWeight: '700',
  },
  weekdayRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: PaperTheme.borderLight,
    paddingBottom: 6,
    marginBottom: 4,
  },
  weekdayCell: {
    flex: 1,
    alignItems: 'center',
  },
  weekdayText: {
    fontSize: 11,
    fontWeight: '700',
    color: PaperTheme.textSecondary,
  },
  loadingBox: {
    paddingVertical: 32,
    alignItems: 'center',
    gap: 8,
  },
  loadingText: {
    fontSize: 12,
    color: PaperTheme.textSecondary,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: '14.2857%',
    alignItems: 'center',
    paddingVertical: 4,
  },
  dayCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircleToday: {
    borderWidth: 1.5,
    borderColor: PaperTheme.accentColor,
    backgroundColor: PaperTheme.accentLight,
  },
  dayCircleSelected: {
    backgroundColor: PaperTheme.accentColor,
  },
  dayNumber: {
    fontSize: 13,
    fontWeight: '600',
    color: PaperTheme.textPrimary,
  },
  dayNumberToday: {
    color: PaperTheme.accentColor,
    fontWeight: '700',
  },
  dayNumberSelected: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    height: 7,
    marginTop: 2,
  },
  eventDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  agendaSection: {
    gap: 10,
  },
  agendaHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  agendaHeader: {
    fontSize: 14,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  agendaCount: {
    fontSize: 12,
    fontWeight: '600',
    color: PaperTheme.textSecondary,
  },
  emptyAgendaCard: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    padding: 20,
    alignItems: 'center',
    gap: 6,
  },
  emptyAgendaTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  emptyAgendaSub: {
    fontSize: 12,
    color: PaperTheme.textSecondary,
    textAlign: 'center',
  },
  jumpNearestBtn: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: PaperTheme.accentLight,
  },
  jumpNearestText: {
    fontSize: 12,
    fontWeight: '700',
    color: PaperTheme.accentColor,
  },
  eventCard: {
    backgroundColor: PaperTheme.cardBg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: PaperTheme.borderColor,
    padding: 13,
    gap: 6,
  },
  eventTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  eventBadgesLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  trxText: {
    fontSize: 11,
    fontWeight: '700',
    color: PaperTheme.textSecondary,
  },
  intervalText: {
    fontSize: 11,
    fontWeight: '600',
    color: PaperTheme.accentColor,
  },
  eventTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: PaperTheme.textPrimary,
  },
  eventAssetSub: {
    fontSize: 12,
    fontWeight: '600',
    color: PaperTheme.textSecondary,
  },
  eventDesc: {
    fontSize: 12,
    color: PaperTheme.textSecondary,
    lineHeight: 17,
  },
  eventFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: PaperTheme.borderLight,
  },
  picRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  picText: {
    fontSize: 12,
    color: PaperTheme.textSecondary,
    fontWeight: '500',
  },
  completePmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PaperTheme.success,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  completePmBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  projectedHint: {
    fontSize: 11,
    fontWeight: '600',
    color: PaperTheme.textMuted,
    fontStyle: 'italic',
  },
  detailHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  detailHintText: {
    fontSize: 12,
    fontWeight: '700',
    color: PaperTheme.accentColor,
  },
});
