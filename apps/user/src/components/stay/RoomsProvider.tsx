"use client";

import { createContext, useCallback, useEffect, useState, type ReactNode } from "react";

import { useReloadOnReturn } from "@/hooks/useReloadOnReturn";
import { ACCOUNT_API } from "@/lib/account";
import { BOOKING_API, type RoomList } from "@/lib/bookings";

interface Rooms {
  list: RoomList | null;
  signedIn: boolean;
  failed: boolean;
  /** Fetches the calendars again, keeping the old ones on screen meanwhile. */
  reload: () => Promise<void>;
}

export const RoomsContext = createContext<Rooms>({
  list: null,
  signedIn: false,
  failed: false,
  reload: async () => {},
});

async function fetchRooms(): Promise<RoomList | null> {
  const response = await fetch(BOOKING_API.rooms, { cache: "no-store" }).catch(() => null);
  return response?.ok ? ((await response.json().catch(() => null)) as RoomList | null) : null;
}

/** One request for the calendars of every home on the page. */
export function RoomsProvider({ children }: { children: ReactNode }) {
  // The browser's Back button from the payment page must not show a stuck button.
  useReloadOnReturn();
  const [list, setList] = useState<RoomList | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    const result = await fetchRooms();
    if (result) setList(result);
    setFailed(!result);
  }, []);

  useEffect(() => {
    void (async () => {
      const session = await fetch(ACCOUNT_API.session).catch(() => null);
      setSignedIn(Boolean(session?.ok));
      await reload();
    })();
  }, [reload]);

  return (
    <RoomsContext.Provider value={{ list, signedIn, failed, reload }}>
      {children}
    </RoomsContext.Provider>
  );
}
