import type { MailLetterStatus } from "@/lib/mail-store";

export type ArrivedReading = {
  ceremony: boolean;
  replay: boolean;
};

/**
 * Recipient's first open of an arrived letter plays the ceremony.
 * A later open goes straight to the paper and may offer a short replay.
 * The sender never watches the recipient opening.
 */
export function arrivedReading(input: {
  viewerId: string;
  senderId: string;
  recipientId?: string;
  status: MailLetterStatus;
}): ArrivedReading {
  const recipient = input.viewerId === input.recipientId;
  if (recipient && input.status === "DELIVERED") {
    return { ceremony: true, replay: false };
  }
  if (recipient && input.status === "OPENED") {
    return { ceremony: false, replay: true };
  }
  return { ceremony: false, replay: false };
}

export function mailLetterSurface(input: {
  inTransit: boolean;
  viewerId: string;
  senderId: string;
  recipientId?: string;
  status: MailLetterStatus;
}): "transit" | "ceremony" | "direct" {
  if (input.inTransit) return "transit";
  return arrivedReading(input).ceremony ? "ceremony" : "direct";
}

export function letterKitOpenProps(reading: ArrivedReading): {
  preview: boolean;
  initiallyOpen: boolean;
  briefReplay: boolean;
} {
  return {
    preview: !reading.ceremony && !reading.replay,
    initiallyOpen: !reading.ceremony,
    briefReplay: reading.replay,
  };
}
