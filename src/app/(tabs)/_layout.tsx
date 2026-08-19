import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function TabLayout() {
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <Tabs
        screenOptions={{
          // Modern Header
          headerTitleAlign: 'center',
          headerStyle: {
            backgroundColor: '#fff',
            height: 55,
          },
          headerShadowVisible: true,

          headerStatusBarHeight: 0, 
          headerTitleStyle: {
            fontSize: 23,
            fontWeight: '800',
            color: '#111827',
            letterSpacing: 0.2,
          },

          tabBarActiveTintColor: '#009688',
          tabBarInactiveTintColor: '#9E9E9E',

          tabBarStyle: {
            position: 'absolute',
            left: 15,
            right: 15,
            bottom: 15,

            height: 68,
            paddingTop: 5,
            paddingBottom: 6,

            borderRadius: 20,

            backgroundColor: '#fff',

            borderTopWidth: 0,

            elevation: 15,

            shadowColor: '#000',
            shadowOpacity: 0.08,
            shadowRadius: 12,
            shadowOffset: {
              width: 0,
              height: 8,
            },
          },

          tabBarLabelStyle: {
            fontSize: 12,
            fontWeight: '600',
            marginBottom: 2,
          },
        }}
      >
        {/* HOME - No Header */}
        <Tabs.Screen
          name="dashboard"
          options={{
            headerShown: false,
            title: 'Home',
            tabBarIcon: ({ color, focused }) => (
              <Ionicons
                name={focused ? 'home' : 'home-outline'}
                size={24}
                color={color}
              />
            ),
          }}
        />

        {/* POS */}
        <Tabs.Screen
          name="pos"
          options={{
            headerShown: true,
            title: 'POS',
            tabBarIcon: ({ color, focused }) => (
              <Ionicons
                name={focused ? 'cart' : 'cart-outline'}
                size={24}
                color={color}
              />
            ),
          }}
        />

        {/* Inventory */}
        <Tabs.Screen
          name="inventory"
          options={{
            headerShown: true,
            title: 'Inventory',
            tabBarIcon: ({ color, focused }) => (
              <Ionicons
                name={focused ? 'cube' : 'cube-outline'}
                size={24}
                color={color}
              />
            ),
          }}
        />
        {/* Credits (Utang) */}
        <Tabs.Screen
          name="credits"
          options={{
            headerShown: true,
            title: 'Credits',
            tabBarIcon: ({ color, focused }) => (
              <Ionicons
                name={focused ? 'card' : 'card-outline'}
                size={24}
                color={color}
              />
            ),
          }}
        />
        {/* History */}
        <Tabs.Screen
          name="history"
          options={{
            headerShown: true,
            title: 'Sales History',
            tabBarIcon: ({ color, focused }) => (
              <Ionicons
                name={focused ? 'time' : 'time-outline'}
                size={24}
                color={color}
              />
            ),
          }}
        />
      </Tabs>
    </SafeAreaView>
  );
}