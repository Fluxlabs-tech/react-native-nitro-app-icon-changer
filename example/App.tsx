import { useCallback, useEffect, useState } from 'react'
import { Alert, Platform, Pressable, StyleSheet, Text } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { getIcon, getIcons, setIcon } from '@fluxlabs/react-native-nitro-app-icon-changer'

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <IconPicker />
    </SafeAreaProvider>
  )
}

/** Lists the app's icons; choosing one switches to it. */
function IconPicker() {
  const [icons, setIcons] = useState<string[]>()
  const [current, setCurrent] = useState<string>()
  const [note, setNote] = useState<string>()

  const load = useCallback(async () => {
    const [names, name] = await Promise.all([getIcons(), getIcon()])
    setIcons(names)
    setCurrent(name)
  }, [])

  useEffect(() => {
    load().catch((error: unknown) => setNote(String(error)))
  }, [load])

  const change = async (name: string) => {
    try {
      // iOS settles this once the user dismisses the system's alert.
      const changed = await setIcon(name)
      setNote(changed ? `The icon is now ${name}.` : `${name} is on already.`)
      await load()
    } catch (error) {
      setNote(`The system refused the change: ${String(error)}`)
    }
  }

  const choose = (name: string) => {
    if (name === current) return
    if (Platform.OS === 'android') {
      // Android closes the app to change its icon, so ask first.
      Alert.alert(
        'Change the icon?',
        'The app closes to change its icon. Open it again from the new icon.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Change', onPress: () => void change(name) },
        ]
      )
    } else {
      void change(name)
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <Text style={styles.title}>App icon</Text>
      {icons === undefined ? (
        <Text style={styles.body}>Loading…</Text>
      ) : icons.length === 0 ? (
        <Text style={styles.body}>This device can't change the app's icon.</Text>
      ) : (
        icons.map((name) => (
          <Pressable
            key={name}
            accessibilityRole="button"
            accessibilityState={{ selected: name === current }}
            onPress={() => choose(name)}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <Text style={styles.name}>{name}</Text>
            {name === current ? <Text style={styles.check}>✓</Text> : null}
          </Pressable>
        ))
      )}
      {note ? <Text style={styles.note}>{note}</Text> : null}
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F4F5F7', paddingHorizontal: 20 },
  title: { fontSize: 28, fontWeight: '700', color: '#111827', marginTop: 24, marginBottom: 16 },
  body: { fontSize: 16, color: '#4B5563' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 8,
  },
  pressed: { opacity: 0.6 },
  name: { fontSize: 17, color: '#111827' },
  check: { fontSize: 17, fontWeight: '700', color: '#2F6BFF' },
  note: { fontSize: 14, color: '#4B5563', marginTop: 16 },
})
