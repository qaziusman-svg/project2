import { Phone, StickyNote, UserRound } from 'lucide-react';
import type { Trip } from '@/lib/types';

interface PassengerInfoProps {
  trip: Pick<Trip, 'passenger_name' | 'passenger_phone' | 'notes'>;
  compact?: boolean;
}

export function PassengerInfo({ trip, compact = false }: PassengerInfoProps) {
  const hasDetails = Boolean(trip.passenger_name || trip.passenger_phone || trip.notes);

  if (!hasDetails) return null;

  return (
    <div className={compact ? 'rounded-xl bg-slate-50 px-3 py-2.5' : 'rounded-2xl border border-slate-100 bg-slate-50 p-3'}>
      <div className="flex items-start gap-2.5">
        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-600">
          <UserRound size={14} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Passenger details</p>
          <p className="mt-0.5 text-sm font-semibold text-slate-800">{trip.passenger_name || 'Name not provided'}</p>
          {trip.passenger_phone && (
            <a
              href={`tel:${trip.passenger_phone}`}
              className="mt-1 flex items-center gap-1.5 text-xs font-medium text-sky-700 hover:text-sky-800"
            >
              <Phone size={12} />
              {trip.passenger_phone}
            </a>
          )}
          {trip.notes && (
            <p className="mt-2 flex items-start gap-1.5 text-xs leading-relaxed text-slate-600">
              <StickyNote size={12} className="mt-0.5 shrink-0 text-slate-400" />
              <span>{trip.notes}</span>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
