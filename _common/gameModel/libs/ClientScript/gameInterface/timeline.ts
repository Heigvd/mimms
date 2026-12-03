import { StartEndAction } from '../game/common/actions/actionBase';
import { getTranslation } from '../tools/translation';
import { getAllActions } from '../UIfacade/actionFacade';
import {
  canBePlayedByCurrentPlayer,
  getAllActors,
  getInterfaceColorClass,
} from '../UIfacade/actorFacade';
import { getSimTime } from '../UIfacade/timeFacade';
import { canActorPlanAction, formatTime, getSimStartDateTime } from './main';

interface Action {
  startTime: number;
  duration: number;
  title: string;
}

interface Timeline {
  id: number;
  role: string;
  timeline: Action[];
  /** The current player can plan the next action of this actor (shows the call to action) */
  canPlanNextAction: boolean;
}

// Potential TODO, use ActionBase / StartEndAction instead of custom interface

/**
 * Build an array of Timelines for the current set of actions/actors
 * @return {Timeline[]}
 */
export function buildTimelineObject(): Timeline[] {
  const timelines: Timeline[] = [];

  const actors = getAllActors().filter(a => a.Role !== 'CASU');
  const actionsPerActor = getAllActions();

  for (const actor of actors) {
    const timeline: Action[] = [];
    // Zero-duration actions are not displayed
    const actions = (actionsPerActor[actor.Uid] || []).filter(a => a.duration() > 0);
    for (const action of actions) {
      timeline.push({
        startTime: action.startTime,
        duration: action.duration(),
        title: (action as StartEndAction).getTitle(),
      });
    }
    timelines.push({
      id: actor.Uid,
      role: actor.Role,
      timeline: timeline,
      canPlanNextAction: canBePlayedByCurrentPlayer(actor.Uid) && canActorPlanAction(actor.Uid),
    });
  }

  return timelines;
}

/**
 *
 * @param {number} maxTime The timelines max displayed time
 * @param {number} currentTime Current time in the game
 * @return {string} HTML timeline markers
 */
function createGridTimes(maxTime: number, currentTime: number): string {
  let columnIndex = 1;
  let steps = maxTime / 60;
  let timer = 0;
  let dateTime = getSimStartDateTime();
  let output = '';

  for (let i = 0; i < steps; i++) {
    let isCurrentTime = timer === currentTime;

    output += createGridSegment(
      1,
      2,
      columnIndex,
      columnIndex + 1,
      '',
      'marker-time',
      `<div class="${isCurrentTime ? 'time current' : 'time'}" ${
        isCurrentTime ? `id="current-time"` : ''
      }">${formatTime(dateTime)}</div>`
    );
    output += createGridSegment(
      1,
      -1,
      columnIndex,
      columnIndex + 1,
      '',
      'marker',
      `<div class="${isCurrentTime ? 'marker-line current' : 'marker-line'}"></div>`
    );
    timer += 60;
    dateTime.setMinutes(dateTime.getMinutes() + 1);
    columnIndex += 2;
  }

  return output;
}

/**
 *
 * @param {number} rowStart Segment CSS grid-row-start
 * @param {number} rowEnd Segment CSS grid-row-end
 * @param {number} columnStart Segment CSS grid-column-start
 * @param {number} columnEnd Segment CSS grid-column-end
 * @param {string} [title] Segment title to be displayed
 * @param {string} [className] Segment class
 * @param {string} [children] Segment children to be displayed
 * @return {string} HTML segment
 */
function createGridSegment(
  rowStart: number,
  rowEnd: number,
  columnStart: number,
  columnEnd: number,
  title?: string,
  className?: string,
  children?: string
): string {
  return `
		<div title="${title ? title : ''}" style="
			grid-row-start:${rowStart};
			grid-row-end:${rowEnd};
			grid-column-start:${columnStart};
			grid-column-end:${columnEnd};
		"
		${className ? `class="${className}"` : ''}
		>
		${title ? `<span class="timeline-segment__label">${title}</span>` : ''}
		${children ? children : ''}
		</div>`;
}

/**
 * Creates the "To plan" call to action, in the first free slot of an idle actor's row
 *
 * @param {number} row The row on which the timeline is
 * @param {Timeline} timeline The actor's timeline
 * @param {boolean} current Is the grid row the actively selected one ?
 * @return {string} HTML call to action
 */
function createNextActionCallToAction(row: number, timeline: Timeline, current: boolean): string {
  // An idle actor has no running action, the first free slot is the current minute
  const column = 2 + Math.floor(getSimTime() / 60) * 2;
  const label = getTranslation('mainSim-interface', 'plan-next-action');
  const className = [
    'timeline-next-action',
    getInterfaceColorClass(timeline.id),
    current ? 'current' : '',
  ]
    .filter(c => c)
    .join(' ');

  return createGridSegment(
    row,
    row + 1,
    column,
    column + 1,
    undefined,
    className,
    `<span class="timeline-next-action__label">${label}</span>`
  );
}

/** Creates a timeline row on the grid
 *
 * @param {number} row The row on which the timeline is
 * @param {boolean} active Is the grid row the actively selected one ?
 * @param {Action[]} actions Actions of a specific actor
 * @return {string} HTML timeline
 */
function createGridRow(row: number, current: boolean, actions: Action[]): string {
  // Starts at 2 and increments by 2 to skip markers positions
  let gridIndex = 2;
  let actionIndex = 0;
  let timer = 0;

  let output = '';

  const simTime = getSimTime();

  while (actionIndex < actions.length) {
    // If the action takes place later than current timer, we move forward
    if (timer === actions[actionIndex]!.startTime) {
      let actionDuration = actions[actionIndex]!.duration;
      let actionStartIndex = gridIndex;
      // Marker positions need to be taken into account
      let actionEndIndex = gridIndex + ((actionDuration / 60) * 2 - 1);

      // TODO Not optimal but working
      const activeclassName = current ? 'timeline-item current' : 'timeline-item';
      const futureClassName = actions[actionIndex]!.startTime >= simTime ? 'planned' : '';
      const animationClassName =
        current && actions[actionIndex]!.startTime >= simTime ? 'timeline-animation' : '';
      let timelineSize = '';
      if (actionDuration === 60) {
        timelineSize = 'col-size-small';
      }

      const className = activeclassName.concat(
        ' ',
        futureClassName,
        ' ',
        timelineSize,
        ' ',
        animationClassName
      );

      const title = actions[actionIndex]!.title;
      output += createGridSegment(row, row + 1, actionStartIndex, actionEndIndex, title, className);

      timer += actionDuration;
      actionIndex++;
      gridIndex += (actionDuration / 60) * 2;
    } else if (timer > actions[actionIndex]!.startTime) {
      // Prevent actions with same startTime, first come first serve
      actionIndex++;
    } else {
      timer += 60;
      gridIndex += 2;
    }
  }

  return output;
}

/**
 * Creates a timeline html grid returned as string
 *
 * @param {number} currentTime The current in game time
 * @param {Timeline[]} timelines Array of timelines to be displayed
 * @return {string} HTML grid
 */
export function createGrid(currentTime: number): string {
  // logger.info('TIMELINE: Generating timeline');
  const timelines = buildTimelineObject();

  // Calculate the total amount of actions represented on the timeline
  // We add empty segments to represent future actions
  const futureSegments = 8;
  // Future time displayed
  const maxTime = currentTime + futureSegments * 60;
  const totalColumns = maxTime / 60;
  const totalRows = timelines.length + 1;

  const currentActorUid = Context.interfaceState?.state?.currentActorUid;

  // The call to action only shows once an actor has an action running at the current time
  // (started now or earlier), a lone actor (e.g. the AL at the beginning) never gets one
  const someoneBusyNow = timelines.some(t =>
    t.timeline.some(a => a.startTime <= currentTime && currentTime < a.startTime + a.duration)
  );
  const idleTimelines = someoneBusyNow ? timelines.filter(t => t.canPlanNextAction) : [];

  let timelinesHTML = '';
  for (let i = 0; i < timelines.length; i++) {
    const timeline = timelines[i]!;
    const active = currentActorUid ? timeline.id === currentActorUid : false;
    timelinesHTML += createGridRow(i + 2, active, timeline.timeline);
    if (idleTimelines.includes(timeline)) {
      timelinesHTML += createNextActionCallToAction(i + 2, timeline, active);
    }
  }

  let markersHTML = createGridTimes(maxTime + 60, currentTime);

  return `
			<div class="timeline-grid" style="display:grid;grid-template-columns: repeat(${totalColumns}, 1em 10em) 1em;grid-template-rows:repeat(${totalRows}, 2em)">
			${timelinesHTML}
			${markersHTML}
			</div>`;
}
