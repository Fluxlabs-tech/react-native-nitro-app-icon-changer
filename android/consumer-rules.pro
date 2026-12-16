# Nitro's C++ autolinking (NitroAppIconChangerOnLoad.cpp) constructs this class by its
# JNI name and calls its methods by name, so R8 must keep both.
-keep class com.margelo.nitro.appiconchanger.HybridAppIconChanger { *; }
