import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Loader2,
  MapPin,
  MessageCircle,
  Users,
  Video,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { PricingConfig } from '../../types';
import { buildWhatsAppUrl, DEFAULT_WHATSAPP_PRIMARY } from './PlanContactModal';

interface TrialSessionSlot {
  slotId: string;
  sessionDate: string;
  title: string;
  timeLabel: string;
  startHour: number;
  startMinute: number;
  durationMinutes: number;
  mode: 'online' | 'offline';
  hostName: string;
  capacity: number;
  bookedCount: number;
  seatsLeft: number;
  summary: string;
}

interface TrialCalendarDay {
  date: string;
  totalSeatsLeft: number;
  sessions: TrialSessionSlot[];
}

interface ConfirmedTrialBooking {
  id: string;
  sessionDate: string;
  slotId: string;
  sessionTitle: string;
  sessionTime: string;
  startHour: number;
  startMinute: number;
  durationMinutes: number;
  mode: 'online' | 'offline';
  hostName: string;
  attendeeName: string;
  attendeeEmail: string;
  attendeePhone: string;
  roleInterest: string;
  notes: string;
  status: string;
  createdAt: number;
}

interface TrialBookingCalendarProps {
  pricingConfig: PricingConfig;
  defaultName?: string;
  defaultEmail?: string;
}

function parseDateParts(isoDate: string): {
  weekdayShort: string;
  dayNum: string;
  monthShort: string;
  fullLabel: string;
} {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return {
    weekdayShort: dt.toLocaleDateString(undefined, { weekday: 'short' }),
    dayNum: String(dt.getDate()).padStart(2, '0'),
    monthShort: dt.toLocaleDateString(undefined, { month: 'short' }),
    fullLabel: dt.toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }),
  };
}

function downloadBookingIcs(booking: ConfirmedTrialBooking) {
  const [y, m, d] = booking.sessionDate.split('-').map(Number);
  const pad = (n: number) => String(n).padStart(2, '0');
  const startDate = new Date(y, (m || 1) - 1, d || 1, booking.startHour, booking.startMinute, 0);
  const endDate = new Date(startDate.getTime() + booking.durationMinutes * 60 * 1000);

  const fmtLocal = (dt: Date) =>
    `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}T${pad(dt.getHours())}${pad(
      dt.getMinutes()
    )}00`;

  const escIcs = (str: string) =>
    String(str || '')
      .replace(/\\/g, '\\\\')
      .replace(/\n/g, '\\n')
      .replace(/,/g, '\\,')
      .replace(/;/g, '\\;');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//EDU by DeenJourney//Trial Class Booking//EN',
    'BEGIN:VEVENT',
    `UID:${booking.id}@edubydeenjourney`,
    `DTSTAMP:${fmtLocal(new Date())}`,
    `DTSTART:${fmtLocal(startDate)}`,
    `DTEND:${fmtLocal(endDate)}`,
    `SUMMARY:${escIcs(`EDU by DeenJourney Trial: ${booking.sessionTitle}`)}`,
    `DESCRIPTION:${escIcs(
      `Reservation Code: ${booking.id}\nMode: ${
        booking.mode === 'offline' ? 'Offline / Hybrid Smart Board' : 'Online Live Demo'
      }\nHost: ${booking.hostName}\nAttendee: ${booking.attendeeName}`
    )}`,
    `LOCATION:${escIcs(
      booking.mode === 'offline' ? 'Campus Smart Board / Hybrid Demo' : 'Online Live Studio (EDU by DeenJourney)'
    )}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([lines], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `edu-trial-${booking.id}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

const ROLE_OPTIONS = [
  { id: 'student', label: 'Student' },
  { id: 'parent', label: 'Parent' },
  { id: 'teacher', label: 'Teacher' },
  { id: 'institute', label: 'Institute' },
] as const;

export const TrialBookingCalendar: React.FC<TrialBookingCalendarProps> = ({
  pricingConfig,
  defaultName = '',
  defaultEmail = '',
}) => {
  const [days, setDays] = useState<TrialCalendarDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [modeFilter, setModeFilter] = useState<'all' | 'online' | 'offline'>('all');
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedSlotId, setSelectedSlotId] = useState('');

  // Form state
  const [attendeeName, setAttendeeName] = useState(defaultName);
  const [attendeeEmail, setAttendeeEmail] = useState(defaultEmail);
  const [attendeePhone, setAttendeePhone] = useState('');
  const [roleInterest, setRoleInterest] = useState<'student' | 'parent' | 'teacher' | 'institute'>(
    'student'
  );
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmedBooking, setConfirmedBooking] = useState<ConfirmedTrialBooking | null>(null);

  const loadSchedule = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await apiFetch<{ days: TrialCalendarDay[] }>('/api/public/trial-sessions');
      const fetched = Array.isArray(data.days) ? data.days : [];
      setDays(fetched);
      if (fetched.length > 0) {
        setSelectedDate((prev) =>
          prev && fetched.some((d) => d.date === prev) ? prev : fetched[0].date
        );
      }
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load upcoming trial sessions.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSchedule();
  }, []);

  useEffect(() => {
    if (defaultName && !attendeeName) setAttendeeName(defaultName);
    if (defaultEmail && !attendeeEmail) setAttendeeEmail(defaultEmail);
  }, [defaultName, defaultEmail]);

  const activeDay = useMemo(
    () => days.find((d) => d.date === selectedDate) || days[0] || null,
    [days, selectedDate]
  );

  const visibleSessions = useMemo(() => {
    if (!activeDay) return [];
    if (modeFilter === 'all') return activeDay.sessions;
    return activeDay.sessions.filter((s) => s.mode === modeFilter);
  }, [activeDay, modeFilter]);

  useEffect(() => {
    if (visibleSessions.length === 0) {
      setSelectedSlotId('');
      return;
    }
    const stillValid = visibleSessions.some((s) => s.slotId === selectedSlotId);
    if (!stillValid) {
      const firstOpen = visibleSessions.find((s) => s.seatsLeft > 0) || visibleSessions[0];
      setSelectedSlotId(firstOpen.slotId);
    }
  }, [visibleSessions, selectedSlotId]);

  const selectedSession = useMemo(
    () => visibleSessions.find((s) => s.slotId === selectedSlotId) || null,
    [visibleSessions, selectedSlotId]
  );

  const handleReserveSeat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDay || !selectedSession) {
      setFormError('Please select a date and available demo session.');
      return;
    }
    if (selectedSession.seatsLeft <= 0) {
      setFormError('This session is currently full. Please choose another time slot.');
      return;
    }
    if (attendeeName.trim().length < 2) {
      setFormError('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(attendeeEmail.trim())) {
      setFormError('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    setFormError('');
    try {
      const res = await apiFetch<{ booking: ConfirmedTrialBooking; seatsLeft: number }>(
        '/api/public/trial-bookings',
        {
          method: 'POST',
          body: JSON.stringify({
            sessionDate: activeDay.date,
            slotId: selectedSession.slotId,
            attendeeName: attendeeName.trim(),
            attendeeEmail: attendeeEmail.trim(),
            attendeePhone: attendeePhone.trim(),
            roleInterest,
            notes: notes.trim(),
          }),
        }
      );

      setConfirmedBooking(res.booking);
      // Immediately reflect updated remaining seats in calendar state
      setDays((prev) =>
        prev.map((day) => {
          if (day.date !== activeDay.date) return day;
          const nextSessions = day.sessions.map((s) =>
            s.slotId === selectedSession.slotId
              ? { ...s, bookedCount: s.bookedCount + 1, seatsLeft: res.seatsLeft }
              : s
          );
          return {
            ...day,
            totalSeatsLeft: nextSessions.reduce((acc, s) => acc + s.seatsLeft, 0),
            sessions: nextSessions,
          };
        })
      );
    } catch (err: any) {
      setFormError(err?.message || 'Could not reserve your seat. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const whatsappConfirmHref = confirmedBooking
    ? buildWhatsAppUrl(
        pricingConfig.whatsappPrimary || DEFAULT_WHATSAPP_PRIMARY,
        [
          'Assalamu Alaikum / Hello EDU by DeenJourney Team,',
          `I just booked a free trial demo seat (Code: ${confirmedBooking.id}).`,
          `Session: ${confirmedBooking.sessionTitle}`,
          `Date & Time: ${parseDateParts(confirmedBooking.sessionDate).fullLabel}, ${confirmedBooking.sessionTime}`,
          `Name: ${confirmedBooking.attendeeName} (${confirmedBooking.roleInterest})`,
          'Please share the joining link / details before class starts.',
        ].join('\n')
      )
    : '';

  return (
    <section
      id="book-trial"
      aria-labelledby="trial-booking-heading"
      className="mt-2 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-100 pb-6 lg:flex-row lg:items-end lg:justify-between dark:border-slate-800">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            Live Demo Sessions · Free Seat Reservation
          </p>
          <h2
            id="trial-booking-heading"
            className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 text-balance sm:text-3xl dark:text-white"
          >
            Book a live trial class on the calendar
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Pick an upcoming date and time slot to experience our Smart Whiteboard, AI Math Solver,
            Explain PPT Studio, and Offline/Hybrid campus tools with a live educator.
          </p>
        </div>

        {/* Mode Filter Segmented Control */}
        <div
          role="group"
          aria-label="Filter trial sessions by delivery mode"
          className="flex items-center gap-1 self-start rounded-lg bg-slate-100 p-1 lg:self-end dark:bg-slate-800/80"
        >
          {(
            [
              { id: 'all', label: 'All Sessions' },
              { id: 'online', label: 'Online' },
              { id: 'offline', label: 'Offline / Hybrid' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setModeFilter(tab.id)}
              className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                modeFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
          Loading upcoming demo sessions...
        </div>
      ) : loadError ? (
        <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-5 py-6 text-center dark:border-rose-900/60 dark:bg-rose-950/30">
          <p className="text-sm font-medium text-rose-800 dark:text-rose-200">{loadError}</p>
          <button
            type="button"
            onClick={loadSchedule}
            className="mt-3 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600"
          >
            Try Again
          </button>
        </div>
      ) : (
        <div className="mt-6 grid gap-8 lg:grid-cols-12">
          {/* Left 7 columns: Calendar Date Grid + Session Slots */}
          <div className="space-y-6 lg:col-span-7">
            <div>
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-900 dark:text-white">
                  1. Choose an upcoming date (Mon–Sat)
                </span>
                <span className="font-mono tabular-nums">Next {days.length} demo days</span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
                {days.map((day) => {
                  const parts = parseDateParts(day.date);
                  const isSelected = activeDay?.date === day.date;
                  const modeSeats =
                    modeFilter === 'all'
                      ? day.totalSeatsLeft
                      : day.sessions
                          .filter((s) => s.mode === modeFilter)
                          .reduce((sum, s) => sum + s.seatsLeft, 0);
                  const soldOut = modeSeats <= 0;

                  return (
                    <button
                      key={day.date}
                      type="button"
                      onClick={() => {
                        setSelectedDate(day.date);
                        setConfirmedBooking(null);
                        setFormError('');
                      }}
                      className={`flex min-h-[76px] flex-col items-center justify-center rounded-xl border px-2 py-2.5 text-center transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                        isSelected
                          ? 'border-blue-600 bg-blue-600 text-white shadow-xs dark:border-blue-500 dark:bg-blue-600'
                          : soldOut
                            ? 'border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-500'
                            : 'border-slate-200 bg-white text-slate-900 hover:border-blue-400 hover:bg-blue-50/40 dark:border-slate-800 dark:bg-slate-900 dark:text-white dark:hover:border-blue-600'
                      }`}
                    >
                      <span
                        className={`text-[11px] font-medium ${
                          isSelected ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {parts.weekdayShort}
                      </span>
                      <span className="mt-0.5 font-mono text-base font-bold tabular-nums">
                        {parts.dayNum}
                      </span>
                      <span
                        className={`text-[10px] font-medium ${
                          isSelected ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {parts.monthShort} ·{' '}
                        <span className="font-mono tabular-nums">
                          {soldOut ? 'Full' : `${modeSeats} open`}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Available Sessions for Selected Date */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-900 dark:text-white">
                  2. Select a demo session
                  {activeDay ? ` · ${parseDateParts(activeDay.date).fullLabel}` : ''}
                </span>
                <span className="text-slate-500 dark:text-slate-400">All sessions are free</span>
              </div>

              <div className="mt-3 divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {visibleSessions.map((session) => {
                  const isPicked = selectedSession?.slotId === session.slotId;
                  const full = session.seatsLeft <= 0;
                  return (
                    <button
                      key={session.slotId}
                      type="button"
                      disabled={full}
                      onClick={() => {
                        setSelectedSlotId(session.slotId);
                        setConfirmedBooking(null);
                        setFormError('');
                      }}
                      className={`flex w-full flex-col gap-2 p-4 text-left transition first:rounded-t-xl last:rounded-b-xl focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-blue-600 ${
                        isPicked
                          ? 'bg-blue-50/70 dark:bg-blue-950/35'
                          : full
                            ? 'cursor-not-allowed bg-slate-50/60 opacity-60 dark:bg-slate-950/40'
                            : 'bg-white hover:bg-slate-50/80 dark:bg-slate-900 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-300">
                          <span className="inline-flex items-center gap-1 font-mono font-semibold tabular-nums text-blue-700 dark:text-blue-400">
                            <Clock className="h-3.5 w-3.5" />
                            {session.timeLabel}
                          </span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                            ·
                          </span>
                          <span className="inline-flex items-center gap-1 font-medium">
                            {session.mode === 'offline' ? (
                              <MapPin className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                            ) : (
                              <Video className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                            )}
                            {session.mode === 'offline' ? 'Offline / Hybrid' : 'Online Live'}
                          </span>
                        </div>

                        <span
                          className={`inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums ${
                            full
                              ? 'text-rose-600 dark:text-rose-400'
                              : session.seatsLeft <= 4
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          <Users className="h-3.5 w-3.5" />
                          {full ? 'Session full' : `${session.seatsLeft} / ${session.capacity} seats left`}
                        </span>
                      </div>

                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-white">
                            {session.title}
                          </p>
                          <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                            {session.summary}
                          </p>
                          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            Host: {session.hostName}
                          </p>
                        </div>
                        <span
                          aria-hidden="true"
                          className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                            isPicked
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-slate-300 dark:border-slate-600'
                          }`}
                        >
                          {isPicked && <CheckCircle2 className="h-3.5 w-3.5" />}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right 5 columns: Instant Seat Reservation Form or Confirmation Ticket */}
          <div className="lg:col-span-5">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-950/60">
              {confirmedBooking ? (
                <div className="space-y-4">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                      <CalendarCheck className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        Seat Reserved · Confirmed
                      </p>
                      <h3 className="mt-0.5 text-base font-bold text-slate-900 dark:text-white">
                        You’re booked for the demo!
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                        Keep your booking code below and add the session to your calendar.
                      </p>
                    </div>
                  </div>

                  <dl className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white text-xs dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center justify-between gap-2 px-4 py-2.5">
                      <dt className="text-slate-500 dark:text-slate-400">Reservation Code</dt>
                      <dd className="font-mono font-bold tracking-wider text-blue-700 dark:text-blue-400">
                        {confirmedBooking.id}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 px-4 py-2.5">
                      <dt className="text-slate-500 dark:text-slate-400">Date</dt>
                      <dd className="font-medium text-slate-900 dark:text-white">
                        {parseDateParts(confirmedBooking.sessionDate).fullLabel}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 px-4 py-2.5">
                      <dt className="text-slate-500 dark:text-slate-400">Time</dt>
                      <dd className="font-mono font-medium tabular-nums text-slate-900 dark:text-white">
                        {confirmedBooking.sessionTime}
                      </dd>
                    </div>
                    <div className="px-4 py-2.5">
                      <dt className="text-slate-500 dark:text-slate-400">Session</dt>
                      <dd className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                        {confirmedBooking.sessionTitle}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2 px-4 py-2.5">
                      <dt className="text-slate-500 dark:text-slate-400">Attendee</dt>
                      <dd className="truncate font-medium text-slate-900 dark:text-white">
                        {confirmedBooking.attendeeName}
                      </dd>
                    </div>
                  </dl>

                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => downloadBookingIcs(confirmedBooking)}
                      className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                    >
                      <Download className="h-4 w-4" />
                      Add to Calendar (.ics)
                    </button>

                    <a
                      href={whatsappConfirmHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-4 w-4" />
                      Get Joining Link on WhatsApp
                      <ExternalLink className="h-3.5 w-3.5 opacity-85" />
                    </a>

                    <button
                      type="button"
                      onClick={() => {
                        setConfirmedBooking(null);
                        setNotes('');
                      }}
                      className="w-full py-1.5 text-center text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                    >
                      Book another demo session
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleReserveSeat} className="space-y-4">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      3. Reserve your free seat
                    </h3>
                    {selectedSession && activeDay ? (
                      <div className="mt-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {selectedSession.title}
                        </p>
                        <p className="mt-1 flex flex-wrap items-center gap-1.5 text-slate-500 dark:text-slate-400">
                          <Calendar className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                          <span>{parseDateParts(activeDay.date).fullLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{selectedSession.timeLabel}</span>
                        </p>
                      </div>
                    ) : (
                      <p className="mt-1 text-xs text-slate-500">
                        Choose a date and session on the left to continue.
                      </p>
                    )}
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      I am booking as
                    </span>
                    <div className="mt-1.5 grid grid-cols-4 gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800">
                      {ROLE_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setRoleInterest(opt.id)}
                          className={`rounded-md py-1.5 text-xs font-medium transition ${
                            roleInterest === opt.id
                              ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="trial-attendee-name"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Full Name
                    </label>
                    <input
                      id="trial-attendee-name"
                      type="text"
                      required
                      maxLength={120}
                      value={attendeeName}
                      onChange={(e) => setAttendeeName(e.target.value)}
                      placeholder="Enter your full name"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="trial-attendee-email"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Email Address
                      </label>
                      <input
                        id="trial-attendee-email"
                        type="email"
                        required
                        maxLength={140}
                        value={attendeeEmail}
                        onChange={(e) => setAttendeeEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="trial-attendee-phone"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        WhatsApp / Phone
                      </label>
                      <input
                        id="trial-attendee-phone"
                        type="tel"
                        maxLength={30}
                        value={attendeePhone}
                        onChange={(e) => setAttendeePhone(e.target.value)}
                        placeholder="Optional mobile number"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="trial-attendee-notes"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Topics or grade level (optional)
                    </label>
                    <input
                      id="trial-attendee-notes"
                      type="text"
                      maxLength={400}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="e.g. Class 10 Math, Smart Board setup for 6 classrooms"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>

                  {formError && (
                    <p
                      role="alert"
                      className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                    >
                      {formError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || !selectedSession || selectedSession.seatsLeft <= 0}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Reserving seat...
                      </>
                    ) : (
                      <>
                        <CalendarCheck className="h-4 w-4" />
                        Reserve Free Trial Seat
                      </>
                    )}
                  </button>

                  <p className="text-center text-[11px] text-slate-500 dark:text-slate-400">
                    Instant confirmation · No payment required · Calendar invite included
                  </p>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
