export const POST_IMAGE_ACCEPT = 'image/jpeg,image/png,image/gif,image/webp';
const IMAGE_TYPES = POST_IMAGE_ACCEPT.split(',');
const IMAGE_EXTENSIONS = /\.(jpe?g|png|gif|webp)$/i;
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

export const todayForPost = () => new Date().toISOString().slice(0, 10);

export function postFormData(type, { itemName, description, date, location, image }) {
  if (!itemName.trim() || !description.trim()) return { error: 'Item name and description are required.' };
  if (!date) return { error: 'Select the date of the item report.' };
  if (date > todayForPost()) return { error: 'The date cannot be in the future.' };
  if (image) {
    if (image.size > MAX_IMAGE_SIZE) return { error: 'The image must be 5 MiB or smaller.' };
    if (!IMAGE_TYPES.includes(image.type) || !IMAGE_EXTENSIONS.test(image.name)) {
      return { error: 'Choose a JPEG, PNG, GIF or WebP image.' };
    }
  }

  const data = new FormData();
  data.append('type', type);
  data.append('itemName', itemName.trim());
  data.append('description', description.trim());
  data.append('date', date);
  data.append('location', JSON.stringify(location));
  if (image) data.append('image', image);
  return { data };
}
