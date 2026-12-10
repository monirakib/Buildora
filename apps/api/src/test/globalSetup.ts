import { MongoBinary } from "mongodb-memory-server-core";

/**
 * Runs once, before any test file starts.
 *
 * Every integration file starts its own throwaway MongoDB, and the first one to
 * run on a machine with nothing cached has to download the MongoDB program. On a
 * fresh CI runner, two test files started at the same moment both tried to
 * download it: the lock file between them broke ("not locked by this process")
 * and one tried to run the program while the other was still writing it
 * (ETXTBSY), failing whole files at random.
 *
 * Fetching the binary here, alone, means the files only ever find it already
 * there. When it is cached (every run after the first) this returns at once.
 */
export default async function downloadMongoOnce() {
  await MongoBinary.getPath();
}
