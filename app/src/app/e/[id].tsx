import { Redirect, useLocalSearchParams } from 'expo-router';

/** Short share-link path (/e/<id>, from the website or exploredearborn://e/<id>) → the event screen. */
export default function ShortEventLink() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Redirect href={{ pathname: '/event/[id]', params: { id } }} />;
}
