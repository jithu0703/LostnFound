import mongoose from 'mongoose';

const postTypes = ['lost', 'found'];
const MAX_SEARCH_LENGTH = 100;

export function postFilter({ type, search }) {
  if ((type !== undefined && !postTypes.includes(type)) ||
      (search !== undefined && (typeof search !== 'string' || search.length > MAX_SEARCH_LENGTH))) {
    return null;
  }

  const filter = {};
  if (type) filter.type = type;
  if (search?.trim()) {
    filter.itemName = { $regex: search.trim().replace(/[.*+?^$(){}|[\]\\]/g, '\\$&'), $options: 'i' };
  }
  return filter;
}

export function validatePostId(_req, res, next, id) {
  if (!mongoose.isObjectIdOrHexString(id)) {
    return res.status(400).json({ message: 'Invalid post ID' });
  }
  next();
}

export function postInput({ type, itemName, description, date, location, imageUrl } = {}) {
  if (!postTypes.includes(type)) return { error: 'Select lost or found for the post type.' };
  if (typeof itemName !== 'string' || !itemName.trim() || typeof description !== 'string' || !description.trim()) {
    return { error: 'Item name and description are required.' };
  }

  const dateValue = typeof date === 'string' ? date.trim() : '';
  const calendarDay = dateValue.match(/^(\d{4}-\d{2}-\d{2})(?:$|T)/)?.[1];
  const parsedDate = new Date(dateValue);
  const parsedDay = new Date(calendarDay ?? NaN);
  if (Number.isNaN(parsedDate.getTime()) || Number.isNaN(parsedDay.getTime()) ||
      parsedDay.toISOString().slice(0, 10) !== calendarDay) {
    return { error: 'Enter a valid item date.' };
  }
  if (parsedDate.getTime() > Date.now()) return { error: 'The item date cannot be in the future.' };

  let parsedLocation = location;
  if (typeof location === 'string') {
    if (location.trim().startsWith('{')) {
      try {
        parsedLocation = JSON.parse(location);
      } catch {
        return { error: 'Enter a valid location.' };
      }
    } else {
      parsedLocation = { block: location };
    }
  }
  if (parsedLocation != null && (typeof parsedLocation !== 'object' || Array.isArray(parsedLocation) ||
      ['block', 'floor', 'room'].some((key) => parsedLocation[key] != null && typeof parsedLocation[key] !== 'string'))) {
    return { error: 'Location block, floor and room must be text.' };
  }

  if (imageUrl != null && (typeof imageUrl !== 'string' ||
      (imageUrl !== '' && !/^(https?:\/\/[^/\s]|\/uploads\/[^/\s])/i.test(imageUrl)))) {
    return { error: 'Enter a valid image URL.' };
  }

  return {
    data: {
      type, itemName: itemName.trim(), description: description.trim(), date: parsedDate,
      location: parsedLocation, imageUrl: imageUrl || undefined,
    },
  };
}
