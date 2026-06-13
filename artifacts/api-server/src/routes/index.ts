import { Router, type IRouter } from "express";
import healthRouter from "./health";
import botRouter from "./bot";
import positionsRouter from "./positions";
import logsRouter from "./logs";
import candlesRouter from "./candles";
import indicatorsRouter from "./indicators";
import statsRouter from "./stats";

const router: IRouter = Router();

router.use(healthRouter);
router.use(botRouter);
router.use(positionsRouter);
router.use(logsRouter);
router.use(candlesRouter);
router.use(indicatorsRouter);
router.use(statsRouter);

export default router;
