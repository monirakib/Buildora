import type { Request, Response } from "express";
import { isValidObjectId } from "mongoose";
import { InspectionVerdict, dhakaDateKey, type WeatherForecastDay } from "@buildora/shared";
import { BuildContract } from "../models/BuildContract";
import { Milestone } from "../models/Milestone";
import { Project } from "../models/Project";
import { SiteDiaryEntry } from "../models/SiteDiaryEntry";
import { getForecast } from "../services/weather";
import { buildOutlook } from "../services/scheduleOutlook";
import { canViewBuild } from "./build.controller";

/** Open-Meteo forecasts up to 16 days; two weeks is as far as is worth planning on. */
const FORECAST_DAYS = 14;

/**
 * GET /api/build/:id/outlook — the weather-aware schedule for a build.
 *
 * Reads the stages, the site diary's rain-day tally and the two-week forecast
 * over the plot, and returns the timeline, a projected handover date and any
 * stage due on a wet day. Nothing is stored: it is worked out fresh each time,
 * so it always matches the schedule as it stands.
 */
export async function getScheduleOutlook(req: Request, res: Response) {
  const { id } = req.params;
  const contract = isValidObjectId(id) ? await BuildContract.findById(id) : null;
  if (!contract || !canViewBuild(contract, req.auth!)) {
    return res.status(404).json({ error: { message: "Build contract not found" } });
  }

  const contractStart = dhakaDateKey(contract.createdAt);
  const [milestones, project, diaryDaysLogged, rainDaysLogged] = await Promise.all([
    Milestone.find({ buildContract: contract._id }).sort({ order: 1 }),
    Project.findById(contract.project).select("location"),
    SiteDiaryEntry.countDocuments({ project: contract.project, date: { $gte: contractStart } }),
    SiteDiaryEntry.countDocuments({
      project: contract.project,
      date: { $gte: contractStart },
      isRainDay: true,
    }),
  ]);

  // The weather is a bonus on top of the schedule: if the service is down the
  // timeline and projection still come back, just without rain warnings.
  let forecast: WeatherForecastDay[] = [];
  let forecastAvailable = false;
  if (project?.location) {
    try {
      forecast = await getForecast(project.location.lat, project.location.lng, FORECAST_DAYS);
      forecastAvailable = true;
    } catch (err) {
      console.error("[outlook] forecast unavailable:", err instanceof Error ? err.message : err);
    }
  }

  const outlook = buildOutlook({
    today: dhakaDateKey(new Date()),
    contractStart,
    milestones: milestones.map((m) => {
      // The day the work was signed off: the latest passing inspection, or the
      // release itself for a stage released without one on record.
      const passed = m.inspections
        .filter((i) => i.verdict !== InspectionVerdict.FAIL)
        .map((i) => i.inspectedAt)
        .sort((a, b) => b.getTime() - a.getTime())[0];
      const finishedAt = passed ?? m.releasedAt;
      return {
        id: m._id.toString(),
        order: m.order,
        title: m.title,
        status: m.status,
        targetDate: m.targetDate ? dhakaDateKey(m.targetDate) : undefined,
        finishedDate: finishedAt ? dhakaDateKey(finishedAt) : undefined,
      };
    }),
    forecast,
    diaryDaysLogged,
    rainDaysLogged,
    hasPlotPin: Boolean(project?.location),
    forecastAvailable,
  });

  return res.json({ data: { outlook } });
}
