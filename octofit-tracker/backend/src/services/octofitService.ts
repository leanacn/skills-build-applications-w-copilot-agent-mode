import { Activity, Team, User, Workout } from '../models/index.js';

function requestError(message: string, status: number) {
  return Object.assign(new Error(message), { status });
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input);
}

function isObjectIdString(input: unknown): input is string {
  return typeof input === 'string' && /^[\da-f]{24}$/i.test(input);
}

export async function listActivities() {
  return Activity.find().lean();
}

export async function createActivity(input: unknown) {
  if (!isRecord(input)) {
    throw requestError('Activity details are required', 400);
  }

  const { userId, teamId, type, minutes } = input;
  const objectIdPattern = /^[\da-f]{24}$/i;
  if (typeof userId !== 'string' || !objectIdPattern.test(userId)) {
    throw requestError('A valid userId is required', 400);
  }
  if (typeof teamId !== 'string' || !objectIdPattern.test(teamId)) {
    throw requestError('A valid teamId is required', 400);
  }
  if (typeof type !== 'string' || type.trim() === '') {
    throw requestError('An activity type is required', 400);
  }
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) {
    throw requestError('Minutes must be a positive number', 400);
  }

  const [userExists, teamExists] = await Promise.all([
    User.exists({ _id: userId }),
    Team.exists({ _id: teamId }),
  ]);
  if (!userExists || !teamExists) {
    throw requestError('The specified user or team does not exist', 404);
  }

  return Activity.create({
    user: userId,
    team: teamId,
    type,
    minutes,
    points: minutes,
    occurredAt: new Date(),
  });
}

export async function listTeams() {
  const teams = await Team.find()
    .populate<{ members: Array<{ _id: InstanceType<typeof User>['_id']; name: string }> }>('members', 'name')
    .lean();

  return teams.map(({ members, ...team }) => ({
    ...team,
    members: members.map((member) => member._id),
    memberNames: members.map((member) => member.name),
  }));
}

export async function createTeam(input: unknown) {
  if (!isRecord(input)) {
    throw requestError('Team details are required', 400);
  }

  const { name, mascot, members } = input;
  if (typeof name !== 'string' || name.trim() === '') {
    throw requestError('A team name is required', 400);
  }
  if (typeof mascot !== 'string' || mascot.trim() === '') {
    throw requestError('A team mascot is required', 400);
  }
  if (members !== undefined && (!Array.isArray(members) || !members.every(isObjectIdString))) {
    throw requestError('Team members must be valid user IDs', 400);
  }

  const memberIds = Array.isArray(members) ? members : [];
  const uniqueMemberIds = [...new Set(memberIds)];
  const existingMembers = await User.countDocuments({ _id: { $in: uniqueMemberIds } });
  if (existingMembers !== uniqueMemberIds.length) {
    throw requestError('One or more team members do not exist', 404);
  }

  return Team.create({ name, mascot, members: uniqueMemberIds });
}

export async function getLeaderboard() {
  const totals = await Team.aggregate<{ teamName: string; totalPoints: number }>([
    {
      $lookup: {
        from: Activity.collection.name,
        localField: '_id',
        foreignField: 'team',
        as: 'activities',
      },
    },
    { $addFields: { totalPoints: { $sum: '$activities.points' } } },
    { $sort: { totalPoints: -1, name: 1 } },
    { $project: { _id: 0, teamName: '$name', totalPoints: 1 } },
  ]);

  return totals.map((entry, index) => ({ ...entry, rank: index + 1 }));
}

function focusForActivity(type: string) {
  switch (type.toLowerCase()) {
    case 'run':
    case 'walk':
    case 'cycle':
      return 'endurance';
    case 'strength':
      return 'strength';
    case 'yoga':
    case 'stretch':
      return 'mobility';
    default:
      return type.toLowerCase();
  }
}

export async function suggestWorkouts(userEmail: string) {
  const user = await User.findOne({ email: userEmail }).lean();
  if (!user) {
    throw requestError('User not found', 404);
  }

  const [workouts, recentActivities] = await Promise.all([
    Workout.find().lean(),
    Activity.find({ user: user._id }).sort({ occurredAt: -1 }).limit(5).lean(),
  ]);
  const goal = user.fitnessGoal.toLowerCase();
  const recentFocus = recentActivities[0] ? focusForActivity(recentActivities[0].type) : undefined;
  const matchingGoal = workouts.filter((workout) => workout.focus.toLowerCase() === goal);
  const matchingActivity = recentFocus
    ? workouts.filter((workout) => workout.focus.toLowerCase() === recentFocus)
    : [];
  const preferredWorkouts = matchingGoal.length > 0
    ? matchingGoal
    : matchingActivity.length > 0
      ? matchingActivity
      : workouts;

  return preferredWorkouts.map((workout) => ({
    ...workout,
    reason: workout.focus.toLowerCase() === goal
      ? `Recommended to support your ${user.fitnessGoal} goal.`
      : recentActivities[0]
        ? `Recommended based on your recent ${recentActivities[0].type} activity.`
        : 'Recommended as a workout option.',
  }));
}

export { User };
