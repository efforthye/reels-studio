import { Config } from "@remotion/cli/config";

/**
 * reels-studio Remotion configuration.
 * 9:16 vertical rendering defaults — see README for CLI examples.
 */
Config.setVideoImageFormat("jpeg");
Config.setOverwriteOutput(true);
Config.setCodec("h264");
Config.setCrf(18);
Config.setConcurrency(2);
