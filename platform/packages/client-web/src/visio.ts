// Téléconsultation vidéo LiveKit, chargée seulement au moment de rejoindre (économie de données).
// Commune aux applications patient et professionnel.
// Vidéo en basse définition, flux adaptatif ; repli audio automatique ou choisi par le patient.
import type { AccesSalle } from './api.js';
import { DecisionRepli, type Qualite } from './repli.js';

export interface EtatVisio {
  connecte: boolean;
  /** L'autre participant (patient ou professionnel) est dans la salle. */
  autrePresent: boolean;
  audioSeulement: boolean;
  /** Le repli audio a été décidé automatiquement (réseau faible). */
  repliAutomatique: boolean;
  /** Consultation commencée en audio seulement pour économiser les données. */
  economieDonnees: boolean;
}

export interface OptionsVisio {
  /**
   * Commencer en audio seulement (téléphone en économie de données, réseau 2G) : ni caméra ni
   * vidéo reçue tant que la personne ne réactive pas la vidéo.
   */
  audioSeulement?: boolean;
}

export interface Visio {
  audioSeulement(actif: boolean): Promise<void>;
  quitter(): Promise<void>;
}

export async function rejoindre(
  acces: AccesSalle,
  conteneur: HTMLElement,
  surEtat: (e: EtatVisio) => void,
  options: OptionsVisio = {},
): Promise<Visio> {
  const lk = await import('livekit-client');
  const room = new lk.Room({
    adaptiveStream: true,
    dynacast: true,
    videoCaptureDefaults: { resolution: lk.VideoPresets.h216.resolution },
    // Voix : préréglage « parole » (24 kbit/s) au lieu de « musique » (48 kbit/s) par défaut, et
    // le silence n'est pas transmis (DTX). Pas de redondance RED : elle renvoie chaque paquet une
    // seconde fois (+55 % mesuré sur une parole simulée) ; la correction d'erreurs propre à Opus
    // (FEC, active par défaut) reste, plus légère. À confirmer au test terrain (pertes en 3G).
    publishDefaults: { audioPreset: lk.AudioPresets.speech, dtx: true, red: false },
  });
  const etat: EtatVisio = {
    connecte: false,
    autrePresent: false,
    audioSeulement: options.audioSeulement === true,
    repliAutomatique: false,
    economieDonnees: options.audioSeulement === true,
  };
  const publier = () => surEtat({ ...etat });
  const decision = new DecisionRepli();
  let qualite: Qualite = 'unknown';

  const appliquerAudioSeulement = async (actif: boolean) => {
    etat.audioSeulement = actif;
    if (!actif) etat.economieDonnees = false;
    await room.localParticipant.setCameraEnabled(!actif).catch(() => undefined);
    for (const p of room.remoteParticipants.values()) {
      for (const pub of p.videoTrackPublications.values()) {
        // L'image disparaît tout de suite ; le serveur arrête ensuite d'envoyer la vidéo.
        if (actif) for (const el of pub.track?.detach() ?? []) el.remove();
        pub.setSubscribed(!actif);
      }
    }
    publier();
  };

  const verifierRepli = () => {
    if (!etat.audioSeulement && decision.observer(qualite, Date.now())) {
      etat.repliAutomatique = true;
      void appliquerAudioSeulement(true);
    }
  };

  room
    .on(lk.RoomEvent.TrackSubscribed, (piste, publication) => {
      // Vidéo arrivée alors que l'audio seulement est choisi (abonnement lancé à la connexion).
      if (etat.audioSeulement && piste.kind === lk.Track.Kind.Video) {
        publication.setSubscribed(false);
        return;
      }
      const el = piste.attach();
      el.dataset['piste'] = piste.kind;
      conteneur.appendChild(el);
    })
    .on(lk.RoomEvent.TrackUnsubscribed, (piste) => {
      for (const el of piste.detach()) el.remove();
    })
    .on(lk.RoomEvent.TrackPublished, (pub) => {
      if (etat.audioSeulement && pub.kind === lk.Track.Kind.Video) pub.setSubscribed(false);
    })
    .on(lk.RoomEvent.ParticipantConnected, () => {
      etat.autrePresent = room.remoteParticipants.size > 0;
      publier();
    })
    .on(lk.RoomEvent.ParticipantDisconnected, () => {
      etat.autrePresent = room.remoteParticipants.size > 0;
      publier();
    })
    .on(lk.RoomEvent.ConnectionQualityChanged, (q, participant) => {
      if (participant.isLocal) {
        qualite = q as Qualite;
        verifierRepli();
      }
    })
    .on(lk.RoomEvent.Disconnected, () => {
      etat.connecte = false;
      publier();
    });

  // La qualité n'est signalée qu'à ses changements : on revérifie chaque seconde.
  const minuterie = setInterval(verifierRepli, 1_000);

  // Micro et caméra d'abord : l'autorisation est demandée avant la connexion (message clair en cas
  // de refus), et le navigateur peut alors proposer ses vraies adresses réseau pour l'appel.
  // En audio seulement dès le départ, la caméra n'est ni demandée ni allumée.
  const pistes = await (etat.audioSeulement
    ? lk.createLocalTracks({ audio: true })
    : lk
        .createLocalTracks({
          audio: true,
          video: { resolution: lk.VideoPresets.h216.resolution },
        })
        .catch(() => lk.createLocalTracks({ audio: true })));
  await room.connect(acces.url, acces.jeton);
  for (const piste of pistes) await room.localParticipant.publishTrack(piste);
  // Vidéos déjà présentes à l'arrivée : le serveur cesse de les envoyer (les suivantes sont
  // refusées à leur publication, voir TrackPublished).
  if (etat.audioSeulement) {
    for (const p of room.remoteParticipants.values()) {
      for (const pub of p.videoTrackPublications.values()) pub.setSubscribed(false);
    }
  }
  etat.connecte = true;
  etat.autrePresent = room.remoteParticipants.size > 0;
  publier();

  return {
    audioSeulement: async (actif) => {
      etat.repliAutomatique = false;
      await appliquerAudioSeulement(actif);
    },
    quitter: async () => {
      clearInterval(minuterie);
      await room.disconnect();
    },
  };
}
