/**
 * notify-browser, host half.
 *
 * The sound itself is synthesized in the browser (see `client.js`), so this entry owns no
 * behavior of its own. It exists because a profile row has to be a plugin for the loader to
 * accept it, and because `dsh-client-modules` reads the `dsh.client` manifest from the
 * package that owns the row: without this module the client bundle would never join the
 * page boot graph or be served through `/plugins`.
 *
 * The one observable thing it does is log a mount line. That line is the marker the
 * verification contour greps for to prove the row activated rather than stayed `pending`;
 * a file written here would instead land inside the installed package tree, which is
 * unwritable in a read-only install and stale after any upgrade.
 *
 * @module @rkfg/dsh-notify-browser
 */

export const name = 'notify-browser'

export const inject = []

export function apply(ctx) {
  ctx.logger('notify-browser').info('host entry mounted: the sound is played by the browser half (client.js)')
}
