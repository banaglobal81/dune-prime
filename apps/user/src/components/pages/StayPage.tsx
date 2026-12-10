import { FREE_CANCEL_DAYS, MAX_NIGHTS, ROOM_IDS } from "@dune-prime/core/domain/booking";

import { PageShell } from "@/components/layout/PageShell";
import { BookingPanel } from "@/components/stay/BookingPanel";
import { Gallery } from "@/components/stay/Gallery";
import { RoomsProvider } from "@/components/stay/RoomsProvider";
import styles from "@/components/stay/Stay.module.css";
import { Section } from "@/components/ui/Section";
import { stayPhotos } from "@/content/photos";
import { getStrings } from "@/lib/i18n/server";
import type { LanguageCode } from "@/lib/languages";
import { fill } from "@/lib/vouchers";

/** Booking a stay: the homes are static, their calendars come from `/api/bookings/rooms/`. */
export function StayPage({ locale }: { locale: LanguageCode }) {
  const dict = getStrings(locale);
  const copy = dict.stay;
  const terms = copy.terms.map((term) => fill(term, { days: FREE_CANCEL_DAYS }));

  return (
    <PageShell locale={locale} route="stay" dict={dict}>
      <Section tone="dark" className={styles.page}>
        <div className={styles.wrap}>
          <h1 className={styles.title}>{copy.title}</h1>
          <p className={styles.lead}>{copy.lead}</p>
          <RoomsProvider>
            {ROOM_IDS.map((id, index) => {
              const room = copy.rooms[id];
              return (
                <article key={id} id={id} className={styles.home} aria-labelledby={`${id}-name`}>
                  {/* Above the photos, so that a phone names the home before showing it. */}
                  <h2 id={`${id}-name`} className={styles.name}>
                    {room.name}
                  </h2>
                  <div className={styles.overview}>
                    <Gallery
                      home={room.name}
                      photos={stayPhotos[id]}
                      alts={room.photos}
                      copy={copy.gallery}
                      eager={index === 0}
                    />
                    <div>
                      <p className={styles.note}>{room.body}</p>
                      <ul className={styles.facts}>
                        {room.facts.map((fact) => (
                          <li key={fact}>{fact}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  <BookingPanel
                    roomId={id}
                    locale={locale}
                    copy={copy}
                    terms={terms}
                    maxNights={MAX_NIGHTS}
                  />
                </article>
              );
            })}
          </RoomsProvider>
        </div>
      </Section>
    </PageShell>
  );
}
