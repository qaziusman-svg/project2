export type Role = 'admin' | 'driver';
export type ProfileStatus = 'pending' | 'approved' | 'active' | 'rejected' | 'suspended';
export type Availability = 'online' | 'on_trip' | 'offline';
export type TripStatus = 'assigned' | 'accepted' | 'rejected' | 'in_progress' | 'completed' | 'cancelled';
export type VehicleType = 'car' | 'minibus' | 'coach' | 'van' | 'other';

export interface Profile {
  id: string;
  role: Role;
  name: string;
  email: string | null;
  phone: string | null;
  status: ProfileStatus;
  last_lat: number | null;
  last_lng: number | null;
  last_seen_at: string | null;
  created_at: string;
}

export interface Driver {
  id: string;
  user_id: string;
  vehicle_type: VehicleType;
  plate_number: string;
  vehicle_make_model: string | null;
  licence_number: string | null;
  seats: number | null;
  availability: Availability;
  last_lat: number | null;
  last_lng: number | null;
  last_seen_at: string | null;
  created_at: string;
}

export interface Trip {
  id: string;
  driver_id: string | null;
  created_by: string;
  passenger_name: string | null;
  passenger_phone: string | null;
  pickup_address: string;
  pickup_lat: number | null;
  pickup_lng: number | null;
  dropoff_address: string;
  dropoff_lat: number | null;
  dropoff_lng: number | null;
  scheduled_at: string | null;
  status: TripStatus;
  started_at: string | null;
  ended_at: string | null;
  duration_seconds: number | null;
  distance_km: number | null;
  notes: string | null;
  reject_reason: string | null;
  created_at: string;
}

export interface TripEvent {
  id: string;
  trip_id: string;
  type: string;
  actor_id: string | null;
  created_at: string;
}

export interface LocationPoint {
  id: number;
  driver_id: string;
  trip_id: string | null;
  lat: number;
  lng: number;
  speed: number | null;
  heading: number | null;
  accuracy: number | null;
  recorded_at: string;
}

export interface Message {
  id: string;
  sender_id: string;
  receiver_id: string;
  trip_id: string | null;
  body: string;
  attachment_url: string | null;
  status: 'sent' | 'delivered' | 'read';
  created_at: string;
}

export interface DriverWithProfile extends Driver {
  profile: Pick<Profile, 'name' | 'phone' | 'email' | 'status'>;
}

export interface TripWithDriver extends Trip {
  driver?: Pick<Driver, 'id' | 'plate_number' | 'vehicle_type'> & {
    profile: Pick<Profile, 'name' | 'phone'>;
  } | null;
}
