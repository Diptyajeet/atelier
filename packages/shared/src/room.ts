/** What the web app and the room agree on. */
export const ROOM_PURPOSE = "room";
export type RoomRole = "owner" | "edit" | "view";

/** Signed by the web app, checked by the room. Good for a minute, and only for opening a connection. */
export interface Ticket {
  room: string;
  name: string;
  role: RoomRole;
  /** The design as it was when the session started. Used only by an empty room. */
  start: Record<string, string>;
}

/** Where someone points: a part of the watch, and a place on it in millimetres. */
export interface Pointing {
  part: string;
  at: [number, number, number];
}

/** What others see about a person in the room. Name and role are written by the room, never by the client. */
export interface Presence {
  name: string;
  role: RoomRole;
  pointing: Pointing | null;
}

export const ROOM_CLOSED = 4001;
export const ROOM_CHANGED = 4003;
export const ROOM_REFUSED = 4008;
export const MOST_PEOPLE = 12;
