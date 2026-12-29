import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Keeps imported calendar events fresh, so a meeting added elsewhere blocks booking times within minutes.
crons.interval("sync calendar feeds", { minutes: 15 }, internal.calendar.syncAll, {});

export default crons;
