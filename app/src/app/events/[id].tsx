import { Redirect, useLocalSearchParams } from 'expo-router';

/** The spec's link format (/events/{id}, /events/{id}?notice=changed) from pushes, emails and Universal Links. */
export default function EventLink() {
  const { id, notice } = useLocalSearchParams<{ id: string; notice?: string }>();
  return <Redirect href={{ pathname: '/event/[id]', params: notice === 'changed' ? { id, notice } : { id } }} />;
}
