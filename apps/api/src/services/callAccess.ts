import { Conversation, sortPair } from "../models/Conversation";
import { Meeting } from "../models/Meeting";

/**
 * Whether one user may ring another.
 *
 * The call buttons in the app live in two places: inside a message thread and
 * on a booked meeting. So a call is allowed when the two people already share
 * one of those. Without this check the socket would ring any user id a client
 * typed in, which lets a stranger ring a professional they have never dealt
 * with, as often as they like.
 */
export async function mayCall(callerId: string, calleeId: string): Promise<boolean> {
  const [userA, userB] = sortPair(callerId, calleeId);
  const thread = await Conversation.exists({ userA, userB });
  if (thread) return true;

  const meeting = await Meeting.exists({
    $or: [
      { landOwner: callerId, architect: calleeId },
      { landOwner: calleeId, architect: callerId },
    ],
  });
  return Boolean(meeting);
}
